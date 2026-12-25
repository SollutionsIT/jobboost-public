import {personalOpen,personalFill} from './personal-browser.js';
import {assertDestination,radarOnly,isJustJoinURL} from './source-policy.js';
import {dismissObstructions} from './popups.js';
import {appendTabs} from './tabs.js';
import { chromium } from 'playwright';
import path from 'node:path';import fs from 'node:fs';
import { publicURL,resolveJobURL } from './jobs.js';
import {inspectFields,findApplicationSurface,fillApplicationFields} from './form-fields.js';
export {inspectFields} from './form-fields.js';
let navigationSettings={};let context;const pages=new Map();let browserClosing=false;let browserStarting=null;
export async function browserContext(dataDir){
 if(browserClosing)throw Error('Приложение выключается.');if(context)return context;if(browserStarting)return browserStarting;
 browserStarting=(async()=>{try{context=await chromium.launchPersistentContext(path.join(dataDir,'browser'),{channel:'chrome',headless:false,viewport:null,args:['--start-maximized']});}catch{if(browserClosing)throw Error('Приложение выключается.');context=await chromium.launchPersistentContext(path.join(dataDir,'browser'),{headless:false,viewport:null});}
 await context.route('**/*',async route=>{const u=route.request().url();if(radarOnly(navigationSettings)&&isJustJoinURL(u))return route.abort();if(!u.startsWith('http'))return route.continue();try{await publicURL(u);await route.continue();}catch{await route.abort();}});
 context.on('close',()=>{context=null;pages.clear();});context.setDefaultTimeout(5000);return context;})();
 try{return await browserStarting;}finally{browserStarting=null;}
}
export async function openBatch(jobs,dataDir,onOpen=()=>{},stopped=()=>false,onError,settings={}){if(settings.browserMode==='personal'){const opened=[];for(const job of jobs){if(stopped())break;try{await personalOpen(job,settings);onOpen(job.id);opened.push(job.id);}catch(e){if(onError)onError(job,e);else throw e;}}return opened;}navigationSettings=settings;const ctx=await browserContext(dataDir);
 return appendTabs(ctx,jobs,async job=>{const url=await resolveJobURL(job);assertDestination(url,settings);await publicURL(url);return url;},onOpen,()=>stopped()||browserClosing,onError);
}
const positive=/thank you for (applying|your application)|application (has been |was )?(submitted|received|sent)|successfully (applied|submitted)|dziękujemy za (przesłanie|aplikację|zgłoszenie)|aplikacja (została )?(wysłana|przesłana)|zgłoszenie (zostało )?(wysłane|przesłane)/i;
export async function applyForm(job,state,{save,log,stopped,resume=false,reviewOnly=false,onOpen=()=>{}}){
 navigationSettings=state.settings;reviewOnly=reviewOnly||/(^|\.)linkedin\.com$/.test(new URL(job.applyUrl||job.url).hostname);
 assertDestination(job.applyUrl||job.url,state.settings);
 if(state.settings.browserMode==='personal')return personalFill(job,state,{stopped,onOpen,save});
 const ctx=await browserContext(state.dataDir);let page=resume?pages.get(job.id):null;
 if(!page||page.isClosed()){
  job.identityFilled=false;job.uploaded=false;await publicURL(job.applyUrl||job.url);page=await ctx.newPage();pages.set(job.id,page);
  await page.route('**/*',async route=>{if(radarOnly(state.settings)&&isJustJoinURL(route.request().url()))return route.abort();return route.fallback();});
  await page.goto(job.applyUrl||job.url,{waitUntil:'domcontentloaded',timeout:45000});
 }
 onOpen(job.id);
 return fillAndSubmitPage(page,job,state,{save,stopped,reviewOnly,pageChanged:p=>pages.set(job.id,p)});
}
// Shared production workflow; integration tests exercise it against local fixture forms.
export async function fillAndSubmitPage(page,job,state,{save=()=>{},stopped=()=>false,reviewOnly=false,pageChanged=()=>{}}={}){
 if(reviewOnly)state={...state,settings:{...state.settings,mode:'review'}};
 await page.bringToFront();
 for(let step=0;step<10;step++){
  if(stopped()||browserClosing)return {status:'review',note:'Остановлено пользователем.'};
  await dismissObstructions(page,()=>stopped()||browserClosing);
  if(/(^|\.)linkedin\.com$/.test(new URL(page.url()).hostname)&&await page.locator('input[type=password]').first().isVisible().catch(()=>false))return {status:'review',note:'LinkedIn: войдите в аккаунт в открытой вкладке, затем снова нажмите «Открыть и заполнить». Пароль вводится только вручную.'};
  const before=await page.locator('body').innerText();if(/this job.*(expired|closed|no longer)|oferta.*(wygasła|nieaktualna)/i.test(before))return {status:'expired',note:'Форма сообщает, что вакансия закрыта.'};
  let surface=await findApplicationSurface(page);
  if(!surface){
   // Repeated Apply buttons often point to the same on-page form (JustJoin).
   const reveal=page.getByRole('button',{name:/^(easy apply(?: to .*)?|continue applying|простая подача заявки|упрощенная подача заявки|упрощённая подача заявки|łatwe aplikowanie|szybka aplikacja|спрощена подача заявки|apply now|apply(?: to .*)?|apply for this job|aplikuj|aplikuj teraz|откликнуться|отклик|подать заявку|відгукнутися|подати заявку)$/i});
   let opened=false;
   for(let i=0;i<await reveal.count();i++)if(await reveal.nth(i).isVisible()){
    const popupPromise=page.waitForEvent('popup',{timeout:1200}).catch(()=>null);
    await reveal.nth(i).click();const popup=await popupPromise;if(popup){page=popup;pageChanged(page);}
    await page.waitForLoadState('domcontentloaded',{timeout:10000}).catch(()=>{});
    // React forms can appear after the navigation event; wait for their controls.
    await page.locator('input[type="file"],input[type="email"]').first().waitFor({state:'attached',timeout:10000}).catch(()=>{});opened=true;break;
   }
   if(opened)continue;
   const links=page.getByRole('link',{name:/^(apply|apply now|aplikuj|aplikuj teraz|откликнуться|подать заявку|відгукнутися|подати заявку)$/i});
   for(let i=0;i<await links.count();i++)if(await links.nth(i).isVisible()){
    const href=await links.nth(i).getAttribute('href');if(href){const u=await publicURL(new URL(href,page.url()).href);assertDestination(u.href,state.settings);await page.goto(u.href,{waitUntil:'domcontentloaded'});opened=true;break;}
   }
   if(opened)continue;
   return {status:'review',note:'Форма не распознана, находится во встроенном окне или требует входа. Вакансия открыта для ручного завершения.'};
  }
  const {scope,frame}=surface;
  if(new URL(page.url()).hostname==='justjoin.it'&&job.letter){
   const messageToggle=scope.getByText(/^(Attach a message for the employer|Dołącz wiadomość do pracodawcy)$/i);
   if(await messageToggle.count()===1){const checkbox=messageToggle.locator('xpath=../..').getByRole('checkbox');if(await checkbox.count()===1)await checkbox.check();}
  }
  const {unknown,uploaded}=await fillApplicationFields(scope,job,state,{stopped:()=>stopped()||browserClosing,save});
  if(unknown.length)return {status:'review',note:'Нужны ответы или согласия: '+unknown.join(' • '),questions:unknown};
  if(await page.locator('iframe[src*="captcha"], iframe[title*="challenge"], .g-recaptcha, .h-captcha').count())return {status:'review',note:'Пройдите CAPTCHA в открытой вкладке и завершите отправку вручную.'};
  const submit=scope.getByRole('button',{name:/^(send application|submit application|apply now|apply|submit|send|wyślij aplikację|wyślij zgłoszenie|aplikuj|wyślij|отправить|отправить заявку|откликнуться|надіслати|надіслати заявку|відгукнутися)$/i});
  if(await submit.count()===1&&await submit.isVisible()){
   if(!uploaded||!job.identityFilled)return {status:'review',note:'Нельзя подтвердить заполнение email и загрузку CV. Проверьте форму вручную.'};
   if(state.settings.mode!=='auto')return {status:'ready',note:'CV и известные поля заполнены. Проверьте форму и нажмите отправку в браузере.'};
   if(job.draftNeedsReview&&!job.letterApproved)return {status:'review',note:'Проверьте письмо: язык не определён или нет точных совпадений навыков с CV.'};
   if(stopped())return {status:'review',note:'Остановлено до отправки.'};
   // Persist before the irreversible click. An ambiguous outcome must never be retried automatically.
   job.status='sending';job.note='Запрос отправки начат';save();
   try{await submit.click();await page.waitForLoadState('domcontentloaded',{timeout:10000}).catch(()=>{});
    await frame.getByText(positive).first().waitFor({timeout:15000});const after=await frame.locator('body').innerText();
    if(positive.test(after)&&!positive.test(before)){
     fs.mkdirSync(path.join(state.dataDir,'receipts'),{recursive:true,mode:0o700});const receipt=path.join(state.dataDir,'receipts',job.id+'.png');await page.screenshot({path:receipt,fullPage:true}).catch(()=>{});pages.delete(job.id);await page.close();return {status:'sent',note:'Страница подтвердила получение заявки.',sentAt:new Date().toISOString(),receipt:job.id+'.png'};
    }
   }catch{}
   return {status:'uncertain',note:'Кнопка отправки нажата, но подтверждение не получено. Проверьте вручную; повторная автоматическая отправка заблокирована.'};
  }
  if(reviewOnly)return {status:uploaded&&job.identityFilled?'ready':'review',note:'Поля заполнены. Проверьте следующий шаг в браузере.'};
  const next=scope.getByRole('button',{name:/^(next|continue|dalej|kontynuuj|następny krok|далее|продолжить|далі|продовжити)$/i});if(await next.count()===1&&await next.isVisible()){
   if(state.settings.mode!=='auto')return {status:'review',note:'Поля заполнены. Проверьте следующий шаг в браузере.'};await next.click();await page.waitForLoadState('domcontentloaded',{timeout:10000}).catch(()=>{});continue;
  }
  const apply=page.getByRole('link',{name:/^(apply|apply now|aplikuj)$/i});if(await apply.count()===1){const href=await apply.getAttribute('href');if(href){const u=await publicURL(new URL(href,page.url()).href);await page.goto(u.href,{waitUntil:'domcontentloaded'});continue;}}
  return {status:'review',note:'Форма не распознана, находится во встроенном окне или требует входа. Вакансия открыта для ручного завершения.'};
 }return {status:'review',note:'Многошаговая форма: завершите в открытом браузере.'};
}

// Only this application's dedicated browser context is closed.
export async function closeBrowser(){browserClosing=true;const pending=browserStarting;try{if(pending)await pending;}catch{}const current=context;context=null;pages.clear();if(current)await current.close();}
