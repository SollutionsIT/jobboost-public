import {cvKeywords} from './lib/matching.js';
import {careerRoutes} from './lib/career-routes.js';
import {accountUsesPersonal} from './lib/browser-routing.js';
import {bridge} from './lib/browser-bridge.js';
import {assertDestination} from './lib/source-policy.js';
import {accountError,accountURL,readHistory,validateHistory,alreadyApplied,requiresAccount} from './lib/justjoin-account.js';
import {radarOnly,isJustJoinJob} from './lib/source-policy.js';
import {linkedinSearchURL} from './lib/linkedin.js';
import {searchAll,sourceMatches,sourceSelected,selectedSources,upsertJob} from './lib/search.js';
import {runtimeRecord,writeRuntime,removeRuntime} from './lib/lifecycle.js';
import express from 'express';import multer from 'multer';import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import mammoth from 'mammoth';import { PDFParse } from 'pdf-parse';import nodemailer from 'nodemailer';
import {state,save,log,dataDir} from './lib/store.js';import {searchJobs,detail,parseDetail,getHTML,matches,publicURL,abortRequests} from './lib/jobs.js';import {draft} from './lib/writing.js';import {applyForm,openBatch,closeBrowser,browserContext} from './lib/automation.js';
const app=express(),port=Number(process.env.PORT||4317),token=crypto.randomBytes(32).toString('hex');const uploads=path.join(dataDir,'uploads');fs.mkdirSync(uploads,{recursive:true,mode:0o700});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:1}});let run={active:false,stop:false,phase:'idle',loaded:0,total:0},timer=null;let smtp=null;let shuttingDown=false;let server;const transports=new Set();const runtime=runtimeRecord(dataDir,port);
app.disable('x-powered-by');app.use((req,res,next)=>{if(![`localhost:${port}`,`127.0.0.1:${port}`].includes(req.headers.host))return res.status(403).json({error:'Только локальный доступ'});res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"});if(!['GET','HEAD'].includes(req.method)&&req.headers['x-jobboost-token']!==token)return res.status(403).json({error:'Обновите страницу приложения.'});next();});app.use(express.json({limit:'1mb'}));app.use(express.static(path.join(import.meta.dirname,'public')));
function requireIdle(){if(shuttingDown)throw Error('Приложение выключается.');if(run.active)throw Error('Сначала остановите текущий запуск и дождитесь завершения.');}
function getJob(id){const j=state.jobs.find(j=>j.id===id);if(!j)throw Error('Вакансия не найдена.');return j;}
function cvReady(){if(!state.cv?.path||!fs.existsSync(state.cv.path))throw Error('Сначала загрузите CV.');if(!state.profile.name||!/^\S+@\S+\.\S+$/.test(state.profile.email))throw Error('Заполните имя и email в профиле.');}
const notRetry=new Set(['sent','sending','uncertain','sent_manual','smtp_accepted']);
const isLinkedInJob=j=>j.sources?.includes('linkedin')||j.source==='LinkedIn';
function eligible(j){return !alreadyApplied(j,state.justjoinAccount)&&j.active&&j.status==='new'&&sourceMatches(j,state.settings);}
app.get('/api/state',(_req,res)=>res.json({apiVersion:2,token,linkedinSearchUrl:linkedinSearchURL(state.settings),profile:state.profile,settings:state.settings,browser:{mode:state.settings.browserMode,...bridge.status()},justjoinAccount:{enabled:state.justjoinAccount.enabled,total:state.justjoinAccount.total,offers:state.justjoinAccount.offers.length,syncedAt:state.justjoinAccount.syncedAt},cv:state.cv?{name:state.cv.name,characters:state.cv.text.length,preview:state.cv.text.slice(0,1200)}:null,jobs:state.jobs.map(j=>({...j,alreadyApplied:alreadyApplied(j,state.justjoinAccount),matchesFilter:sourceMatches(j,state.settings),matchesSource:sourceSelected(j,state.settings),matchedSources:selectedSources(j,state.settings)})),events:state.events,run,lastScan:state.lastScan,smtpReady:!!smtp,monitorScheduled:!!timer}));
const stopCareer=careerRoutes(app,{state,save,log,searchRecommended});
let accountPage;let historyCheckedAt=0;let runTask=null;
async function accountBrowserPage(){const ctx=await browserContext(dataDir);if(!accountPage||accountPage.isClosed())accountPage=await ctx.newPage();return accountPage;}
async function syncAccount(){
 if(accountUsesPersonal(state.settings)){const next=validateHistory(await bridge.request('history'));if(run.stop||shuttingDown)throw Error('Остановлено пользователем.');return acceptHistory(next);}
 const page=await accountBrowserPage();await page.goto(accountURL,{waitUntil:'domcontentloaded',timeout:45000});
 await page.getByRole('heading',{name:'Applications',exact:true}).waitFor({timeout:12000}).catch(()=>{throw accountError('JustJoin: войдите в аккаунт в браузере приложения.');});
 // Wait for the complete list; never interpret loading or a partial list as empty history.
 await page.waitForFunction(()=>{const main=document.querySelector('main');const all=[...(main?.querySelectorAll('button,[role=button]')||[])].find(b=>/^All\s*\d+$/.test(b.textContent.trim()));return all&&[...(main?.querySelectorAll('a')||[])].filter(a=>a.textContent.trim()==='Show offer').length===Number(all.textContent.replace(/\D/g,''));},{},{timeout:15000}).catch(()=>{throw accountError('JustJoin: история загружена не полностью. Отклик остановлен.');});
 const next=await readHistory(page);if(run.stop||shuttingDown)throw Error('Остановлено пользователем.');
 return acceptHistory(next);
}
function acceptHistory(next){const old=state.justjoinAccount;state.justjoinAccount={...next,enabled:true,offers:old.accountId===next.accountId?[...new Set([...old.offers,...next.offers])]:next.offers};save();historyCheckedAt=Date.now();log('История JustJoin синхронизирована.');return state.justjoinAccount;}
async function checkAccount(job){
 if(requiresAccount(job,state.justjoinAccount)&&Date.now()-historyCheckedAt>60000){try{await syncAccount();}catch(e){throw accountError(e.message);}}
 if(alreadyApplied(job,state.justjoinAccount))throw accountError('JustJoin: отклик уже есть в истории аккаунта. Повтор заблокирован.');
}
app.post('/api/justjoin/connect',async(_req,res)=>{requireIdle();run.active=true;try{if(accountUsesPersonal(state.settings)){await bridge.request('account');state.justjoinAccount.enabled=true;historyCheckedAt=0;save();return res.json({ok:true});}const page=await accountBrowserPage();await page.goto(accountURL,{waitUntil:'domcontentloaded',timeout:45000});await page.bringToFront();state.justjoinAccount.enabled=true;historyCheckedAt=0;save();res.json({ok:true});}finally{run.active=false;}});
app.post('/api/justjoin/sync',async(_req,res)=>{requireIdle();run.stop=false;run.active=true;try{await syncAccount();res.json({ok:true});}finally{run.active=false;}});
function bridgeAuth(req){if(req.headers['x-jobboost-token']!==token)throw Error('Обновите подключение расширения Job Boost.');}
app.post('/api/browser/connect',(req,res)=>{requireIdle();if(!/^[a-f0-9-]{36}$/i.test(req.body.clientId||''))throw Error('Invalid browser client');const result=bridge.connect(req.body.clientId,req.body.label);res.json(result);});
app.get('/api/browser/next',(req,res)=>{bridgeAuth(req);res.json(bridge.next(req.query.client));});
app.post('/api/browser/result',(req,res)=>{if(req.body.clientId!==bridge.client?.id)throw Error('Wrong browser client');bridge.complete(req.body.id,req.body.result,req.body.error);res.json({ok:true});});
app.post('/api/browser/disconnect',(req,res)=>{if(req.body.clientId!==bridge.client?.id)throw Error('Wrong browser client');bridge.cancel();bridge.client=null;res.json({ok:true});});
app.post('/api/browser/validate',async(req,res)=>{const url=await publicURL(req.body.url);assertDestination(url.href,req.body.settings||state.settings);res.json({ok:true});});
app.get('/api/browser/extension',(_req,res)=>res.download(path.join(import.meta.dirname,'Job Boost Chrome.zip')));
app.get('/api/health',(_req,res)=>res.json({...runtime,token,shuttingDown}));
app.post('/api/shutdown',(_req,res)=>{res.json({ok:true,message:'Job Boost выключается'});setImmediate(()=>shutdown());});
app.post('/api/settings',(req,res)=>{requireIdle();const previous=JSON.stringify({profile:state.profile,contract:state.settings.contract,salaryPoint:state.settings.salaryPoint});const p={...state.profile,...req.body.profile},s={...state.settings,...req.body.settings};if(!Number.isSafeInteger(Number(s.tabBatchSize))||Number(s.tabBatchSize)<0)throw Error('Количество вкладок: целое число от 0; 0 означает все найденные.');const string=(v,n=250)=>String(v??'').trim().slice(0,n);
 state.profile={name:string(p.name),firstName:string(p.firstName),lastName:string(p.lastName),email:string(p.email),phone:string(p.phone),linkedin:string(p.linkedin),remember:p.remember!==false,answers:(Array.isArray(p.answers)?p.answers:[]).slice(0,100).map(a=>({question:string(a.question,1500),answer:string(a.answer,3000)})).filter(a=>a.question&&a.answer)};
 state.settings={justjoinBrowserMode:['personal','dedicated'].includes(s.justjoinBrowserMode)?s.justjoinBrowserMode:'',browserMode:s.browserMode==='dedicated'?'dedicated':'personal',sources:Array.isArray(s.sources)?s.sources.filter(x=>['itradar','justjoin','linkedin','import'].includes(x)):state.settings.sources,salaryOnly:s.salaryOnly!==false,keywords:string(s.keywords,500),category:['testing','security','qa-security','all'].includes(s.category)?s.category:'all',country:s.country==='all'?'all':'PL',locationScope:s.locationScope==='city'?'city':'country',city:s.locationScope==='city'?string(s.city):'',remoteOnly:!!s.remoteOnly,level:['junior','mid','senior'].includes(s.level)?s.level:'',contract:['b2b','permanent','mandate_contract'].includes(s.contract)?s.contract:'b2b',salaryPoint:['min','mid','max'].includes(s.salaryPoint)?s.salaryPoint:'max',mode:s.mode==='auto'?'auto':'review',tabBatchSize:Number(s.tabBatchSize),limit:Math.max(1,Math.min(100,Number(s.limit)||10)),monitorMinutes:Math.max(0,Math.min(1440,Number(s.monitorMinutes)||0))};if(!state.settings.sources.length)state.settings.sources=['itradar','justjoin'];if(state.settings.monitorMinutes&&state.settings.monitorMinutes<15)state.settings.monitorMinutes=15;if(previous!==JSON.stringify({profile:state.profile,contract:state.settings.contract,salaryPoint:state.settings.salaryPoint}))for(const j of state.jobs)if(!notRetry.has(j.status)){j.letterApproved=false;j.uploaded=false;j.identityFilled=false;}save();log('Настройки сохранены');res.json({ok:true});});
app.post('/api/cv',upload.single('cv'),async(req,res)=>{requireIdle();if(!req.file)throw Error('Выберите файл.');const ext=path.extname(req.file.originalname).toLowerCase();let text='';if(ext==='.pdf'){const reader=new PDFParse({data:req.file.buffer});try{text=(await reader.getText()).text;}finally{await reader.destroy();}}else if(ext==='.docx')text=(await mammoth.extractRawText({buffer:req.file.buffer})).value;else if(ext==='.txt')text=req.file.buffer.toString('utf8');else throw Error('Поддерживаются PDF, DOCX и TXT.');if(text.trim().length<80)throw Error('В CV мало распознаваемого текста. Для скана нужен PDF с текстовым слоем или DOCX.');
 const file=path.join(uploads,crypto.randomUUID()+ext);fs.writeFileSync(file,req.file.buffer,{mode:0o600});const old=state.cv?.path;state.cv={path:file,name:path.basename(req.file.originalname),text:text.slice(0,80000)};for(const j of state.jobs)if(!notRetry.has(j.status)){j.letterApproved=false;j.uploaded=false;j.identityFilled=false;}save();if(old&&old.startsWith(uploads+path.sep))fs.rmSync(old,{force:true});log('CV загружено и прочитано локально.');res.json({ok:true});});
app.get('/api/cv',(_req,res)=>{if(!state.cv)throw Error('CV не загружено.');res.download(state.cv.path,state.cv.name);});
async function scan(refreshHistory=true){if(refreshHistory&&state.justjoinAccount.enabled&&(state.settings.sources.includes('justjoin')))await syncAccount();run.phase='search';const scanAt=new Date().toISOString();const result=await searchAll(state.settings,(jobs,progress)=>{for(const j of jobs)upsertJob(state.jobs,j,scanAt);Object.assign(run,progress);save();},()=>run.stop);state.lastScan={at:scanAt,...result};for(const source of result.sources){if(source.error)log(source.source+': '+source.error,'error');if(source.note)log(source.note);}log(`Поиск: просмотрено ${result.total} записей источников. В очереди по фильтрам: ${state.jobs.filter(eligible).length}. ${result.complete?'Проход завершён.':'Проход неполный — см. журнал.'}`);}
async function prepare(job,forApplication=false,reviewOnly=false){if(forApplication)await checkAccount(job);const fresh=!forApplication&&job.detailLoaded&&job.description?job:await detail(job,state.settings);if(forApplication)await checkAccount(fresh);Object.assign(job,fresh);if(!job.active){job.status='expired';job.note='Истёк срок публикации';save();return false;}if(forApplication&&!reviewOnly&&state.settings.mode==='auto'&&!/(^|,\s*)(PL|Poland|Polska)(,|$)/i.test(job.country)){job.status='review';job.note='Не подтверждена локация в Польше. Проверьте условия вакансии.';save();return false;}
 if(!job.letterApproved){const d=await stopCareer.letter(job)||draft(job,state.profile,state.settings,state.cv.text);job.letter=d.text;job.language=d.language;job.overlap=d.skills;job.draftNeedsReview=d.needsReview;job.letterMethod=d.method;}
 save();return true;}
async function processJob(job,resume=false,reviewOnly=false){if(radarOnly(state.settings)&&isJustJoinJob(job))throw Error('ITRadar: переход на Just Join IT исключён настройками источника.');await checkAccount(job);reviewOnly=state.settings.browserMode==='personal'||reviewOnly||isLinkedInJob(job);if(notRetry.has(job.status)||state.jobs.some(j=>j.id!==job.id&&j.company===job.company&&j.title===job.title&&notRetry.has(j.status)))throw Error('Повторная отправка заблокирована. Проверьте историю.');try{if(!await prepare(job,true,reviewOnly)){log(job.note,'info',job.id);return;}}catch(error){if(error.code==='AI_GENERATION_FAILED'||error.code==='SOURCE_EXCLUDED'||error.code==='ACCOUNT_CHECK_FAILED'||!reviewOnly||run.stop||shuttingDown)throw error;log(error.message,'error',job.id);}
 if(run.stop||shuttingDown)return;
 const result=await applyForm(job,{...state,dataDir},{save,log,stopped:()=>run.stop||shuttingDown,resume,reviewOnly,onOpen:()=>{job.openedAt=new Date().toISOString();save();}});Object.assign(job,result);save();log(`${job.title}: ${job.note}`,job.status==='sent'?'success':'info',job.id);}
function schedule(){clearTimeout(timer);timer=null;if(state.settings.monitorMinutes>0&&!run.stop&&!shuttingDown){timer=setTimeout(()=>{timer=null;if(!run.active&&!shuttingDown)launch(true);else if(!shuttingDown)schedule();},state.settings.monitorMinutes*60000);timer.unref();}}
async function interactiveIdle(){
 if(run.active&&run.phase==='search'&&runTask){
  run.stop=true;clearTimeout(timer);timer=null;abortRequests();
  log('Поиск прерван для ручной работы с вакансией.');await runTask;
 }
 requireIdle();
}
function launch(apply){
 requireIdle();if(apply)cvReady();clearTimeout(timer);timer=null;
 run={active:true,stop:false,phase:apply?'apply':'search',loaded:0,total:0};
 runTask=(async()=>{
  try{
   if(apply&&state.jobs.some(eligible)){
    if(state.justjoinAccount.enabled&&state.settings.sources.includes('justjoin'))await syncAccount();
   }else await scan(apply);
   if(apply&&!run.stop){
    const jobs=state.jobs.filter(eligible).slice(0,state.settings.limit);
    run.phase='apply';run.total=jobs.length;run.loaded=0;run.message='';
    for(const j of jobs){
     if(run.stop)break;
     try{await processJob(j);}catch(e){j.status=notRetry.has(j.status)?'uncertain':'review';j.note=e.message;save();log(`${j.title}: ${e.message}`,'error',j.id);}
     run.loaded++;await new Promise(r=>setTimeout(r,1500));
    }
   }
  }catch(e){if(!run.stop)log(e.message,'error');}
  finally{run.active=false;run.phase='idle';if(apply&&!run.stop)schedule();}
 })();
}

function searchRecommended(){
 requireIdle();if(!state.cv?.text)throw Error('Сначала загрузите CV.');
 const words=cvKeywords(state.cv.text);if(!words.length)throw Error('Не найдены ключевые слова в CV.');
 const qa=words.includes('QA'),security=words.some(w=>['Security','SIEM','IAM','Penetration testing'].includes(w));
 const settings={...state.settings,keywords:qa||security?[...(qa?['qa']:[]),...(security?['security']:[])].join(', '):words.slice(0,5).join(', '),category:qa&&security?'qa-security':qa?'testing':security?'security':'all'};
 clearTimeout(timer);timer=null;run={active:true,stop:false,phase:'search',loaded:0,total:0};
 runTask=(async()=>{try{const at=new Date().toISOString();const result=await searchAll(settings,(jobs,progress)=>{for(const j of jobs)upsertJob(state.jobs,j,at);Object.assign(run,progress);save();},()=>run.stop);state.lastScan={at,...result};for(const source of result.sources)if(source.error)log(source.source+': '+source.error,'error');log('Поиск по CV завершён. Фильтры обычного поиска сохранены.');}catch(e){if(!run.stop)log(e.message,'error');}finally{run.active=false;run.phase='idle';save();}})();
}

app.post('/api/scan',(_req,res)=>{launch(false);res.json({ok:true});});app.post('/api/start',(_req,res)=>{launch(true);res.json({ok:true});});app.post('/api/stop',(_req,res)=>{stopCareer();run.stop=true;clearTimeout(timer);timer=null;abortRequests();bridge.cancel();log('Запрошена остановка. Уже отправленный запрос отменить нельзя.');res.json({ok:true});});
app.post('/api/import',async(req,res)=>{requireIdle();const url=(await publicURL(req.body.url)).href;const j=parseDetail(await getHTML(url),url);const existing=state.jobs.find(x=>x.id===j.id);if(existing)existing.sources=[...new Set([...(existing.sources||selectedSources(existing,{sources:['itradar','justjoin','linkedin','import']})),'import'])];else state.jobs.push({...j,sources:['import']});save();log('Вакансия добавлена','info',j.id);res.json({ok:true,id:j.id});});
app.post('/api/jobs/:id/prepare',async(req,res)=>{await interactiveIdle();cvReady();run.stop=false;run.active=true;try{const j=getJob(req.params.id);await prepare(j);log('Письмо подготовлено','info',j.id);res.json(j);}finally{run.active=false;}});
app.post('/api/jobs/:id/letter',(req,res)=>{requireIdle();const j=getJob(req.params.id);j.letter=String(req.body.letter||'').slice(0,15000);j.letterApproved=!!j.letter.trim();save();log('Проверенный текст сохранён','info',j.id);res.json({ok:true});});
app.post('/api/jobs/:id/apply',async(req,res)=>{await interactiveIdle();cvReady();const j=getJob(req.params.id);run={active:true,stop:false,phase:'apply',loaded:0,total:0};try{await processJob(j,true);res.json(j);}catch(e){if(!notRetry.has(j.status)||j.status==='sending'){j.status=j.status==='sending'?'uncertain':'review';j.note=e.message;save();}log(e.message,'error',j.id);e.logged=true;throw e;}finally{run.active=false;run.phase='idle';}});
app.post('/api/jobs/:id/open',async(req,res)=>{
 await interactiveIdle();const j=getJob(req.params.id);if(radarOnly(state.settings)&&isJustJoinJob(j))throw Error('ITRadar: переход на Just Join IT исключён настройками источника.');const viewOnly=alreadyApplied(j,state.justjoinAccount)||notRetry.has(j.status);if(!viewOnly)cvReady();
 run={active:true,stop:false,phase:'open',loaded:0,total:1};
 try{
  if(viewOnly)await openBatch([j],dataDir,()=>{j.openedAt=new Date().toISOString();save();},()=>run.stop||shuttingDown,undefined,state.settings);
  else await processJob(j,true,true);
  res.json(j);
 }catch(e){if(!notRetry.has(j.status)){j.status='review';j.note=e.message;save();}log(e.message,'error',j.id);e.logged=true;throw e;}finally{run.active=false;run.phase='idle';}
});
app.post('/api/jobs/:id/status',(req,res)=>{
 requireIdle();const j=getJob(req.params.id),requested=req.body.status;
 if(!['skipped','sent','sent_manual','new'].includes(requested))throw Error('Недопустимый статус.');
 const confirming=['sent','sent_manual'].includes(requested);
 if(notRetry.has(j.status)&&!confirming)throw Error('Нельзя повторно поставить отправленную или неопределённую заявку в очередь.');
 if(confirming){
  const now=new Date().toISOString();
  Object.assign(j,{status:'sent',note:'Отправку подтвердил пользователь.',sentAt:j.sentAt||now,confirmedAt:j.confirmedAt||now,confirmationSource:j.confirmationSource||'user'});
 }else j.status=requested;
 log('Статус вакансии: '+j.status,'info',j.id);save();res.json({ok:true});
});
app.post('/api/open-batch',async(_req,res)=>{
 await interactiveIdle();const available=state.jobs.filter(j=>eligible(j)&&!j.openedAt);const jobs=state.settings.tabBatchSize===0?available:available.slice(0,state.settings.tabBatchSize);
 if(!jobs.length)throw Error('Нет новых вакансий для открытия.');
 cvReady();run={active:true,stop:false,phase:'open',loaded:0,total:jobs.length};let opened=0;
 try{
  for(const job of jobs){
   if(run.stop||shuttingDown)break;
   try{
    const before=job.openedAt;await processJob(job,true,true);if(job.openedAt&&job.openedAt!==before)opened++;
   }catch(error){if(!notRetry.has(job.status)){job.status='review';job.note=error.message;}log(error.message,'error',job.id);}
   run.loaded++;save();
  }
  log('Открыто вакансий: '+opened);res.json({opened});
 }finally{run.active=false;run.phase='idle';}
});
app.get('/api/jobs/:id/eml',async(req,res)=>{cvReady();const j=getJob(req.params.id);if(!j.letter)throw Error('Сначала подготовьте письмо.');const msg=await nodemailer.createTransport({streamTransport:true,buffer:true,newline:'unix'}).sendMail({from:{name:state.profile.name,address:state.profile.email},subject:`${j.title} — ${state.profile.name}`,text:j.letter,headers:{'X-Unsent':'1'},attachments:[{filename:state.cv.name,content:fs.readFileSync(state.cv.path)}]});res.type('message/rfc822').attachment('application.eml').send(msg.message);});
app.post('/api/smtp',async(req,res)=>{requireIdle();const x=req.body;if(!x.host||!x.user||!x.password||!['465','587'].includes(String(x.port)))throw Error('Нужны SMTP-сервер, порт 465/587, логин и пароль приложения.');smtp={host:String(x.host),port:Number(x.port),secure:Number(x.port)===465,requireTLS:true,auth:{user:String(x.user),pass:String(x.password)},connectionTimeout:15000};const transport=nodemailer.createTransport(smtp);try{await transport.verify();}catch(e){smtp=null;throw Error('SMTP: '+e.message);}finally{transport.close();}res.json({ok:true});});
app.post('/api/jobs/:id/email',async(req,res)=>{requireIdle();cvReady();if(!smtp)throw Error('Для отправки писем подключите SMTP в настройках.');const j=getJob(req.params.id);if(notRetry.has(j.status))throw Error('Повторная отправка заблокирована.');if(!j.letterApproved)throw Error('Сначала проверьте и сохраните письмо.');const to=String(req.body.to||'').trim();if(!/^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(to))throw Error('Укажите один email для отклика из вакансии.');run.active=true;run.stop=false;try{await checkAccount(j);}catch(error){run.active=false;throw error;}j.status='sending';save();try{await detail(j).then(async f=>{await checkAccount(f);if(!f.active)throw Error('Вакансия закрыта');});if(run.stop||shuttingDown)throw Error('Отправка остановлена');const transport=nodemailer.createTransport(smtp);transports.add(transport);const result=await transport.sendMail({from:{name:state.profile.name,address:smtp.auth.user},replyTo:state.profile.email,to,subject:`${j.title} — ${state.profile.name}`,text:j.letter,attachments:[{filename:state.cv.name,content:fs.readFileSync(state.cv.path)}]}).finally(()=>{transport.close();transports.delete(transport);});if(!result.accepted.length)throw Error('SMTP не принял получателя');Object.assign(j,{status:'smtp_accepted',note:'Почтовый сервер принял письмо. Доставка адресату не подтверждена.',messageId:result.messageId,sentAt:new Date().toISOString(),recipient:to});save();res.json({ok:true});}catch(e){j.status='uncertain';j.note=e.message;save();throw e;}finally{run.active=false;}});
app.get('/api/receipts/:name',(req,res)=>{if(!/^[a-f0-9]{20}\.png$/.test(req.params.name))return res.sendStatus(404);res.sendFile(path.join(dataDir,'receipts',req.params.name));});
app.use((err,req,res,_next)=>{if(!shuttingDown&&!err.logged)log(err.message||'Ошибка приложения','error',req.params?.id);res.status(400).json({error:err.message||'Ошибка приложения'});});
async function shutdown(){
 if(shuttingDown)return;shuttingDown=true;run.stop=true;clearTimeout(timer);timer=null;abortRequests();stopCareer();smtp=null;
 for(const t of transports)t.close();transports.clear();
 for(const j of state.jobs)if(j.status==='sending'){j.status='uncertain';j.note='Приложение остановлено во время отправки. Проверьте получение; автоматический повтор запрещён.';}
 log('Полная остановка Job Boost: очередь и мониторинг выключены.');
 const deadline=setTimeout(()=>{removeRuntime(dataDir);process.exit(0);},10000);deadline.unref();
 const httpClosed=new Promise(resolve=>{if(server){server.close(resolve);server.closeIdleConnections();}else resolve();});
 await bridge.shutdown();try{await closeBrowser();}catch{}await httpClosed;save();removeRuntime(dataDir);clearTimeout(deadline);process.exit(0);
}
process.on('SIGINT',()=>shutdown());process.on('SIGTERM',()=>shutdown());
server=app.listen(port,'127.0.0.1',()=>{writeRuntime(dataDir,runtime);console.log(`Job Boost: http://127.0.0.1:${port}`);});
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Job Boost уже запущен на этом порту.':error.message);process.exit(1);});
