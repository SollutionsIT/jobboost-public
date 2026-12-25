import {localCareer} from './local-career.js';
import {language} from './writing.js';
import crypto from 'node:crypto';
import {cvKeywords,matchJob} from './matching.js';
import {alreadyApplied} from './justjoin-account.js';
import {sourceMatches} from './search.js';
import {buildCareerMessages,cvHash,vacancyFromURL,generateCareer} from './career.js';
export function careerRoutes(app,{state,save,log,searchRecommended,generate=generateCareer}){
 const keys={openai:process.env.OPENAI_API_KEY||'',gemini:process.env.GEMINI_API_KEY||''};let controller=null;let cacheKey='',cache;
 state.careerAI={provider:'local',model:'',consent:false,...state.careerAI};
 state.careerChat={messages:[],job:null,cvHash:null,...state.careerChat};
 const config=()=>({...state.careerAI,hasKey:!!keys[state.careerAI.provider],active:!!controller});
 function ready(){const provider=state.careerAI.provider;if(provider!=='local'&&!state.careerAI.model)throw Error('Укажите модель в настройках AI-чата.');if(['openai','gemini'].includes(provider)&&(!keys[provider]||!state.careerAI.consent)){const name=provider==='gemini'?'Gemini':'OpenAI';throw Error(!keys[provider]?'Укажите '+name+' API key в настройках чата.':'Подтвердите передачу CV и сообщений в '+name+' в настройках чата.');}}
 app.get('/api/recommendations',(_req,res)=>{
  if(!state.cv)return res.json({keywords:[],jobs:[],hasCV:false});
  const available=state.jobs.filter(j=>j.active&&j.status==='new'&&!alreadyApplied(j,state.justjoinAccount)&&sourceMatches(j,{...state.settings,keywords:'',category:'all'}));
  const signature=crypto.createHash('sha256').update(JSON.stringify([state.cv.text,available])).digest('hex');
  if(signature!==cacheKey){const keywords=cvKeywords(state.cv.text);cache={hasCV:true,keywords,jobs:available.map(j=>({id:j.id,...matchJob(j,keywords,state.cv.text)})).filter(j=>j.score>0).sort((a,b)=>b.score-a.score||b.requirementCount-a.requirementCount)};cacheKey=signature;}
  res.json(cache);
 });
 app.post('/api/recommendations/search',(_req,res)=>{searchRecommended();res.json({ok:true});});
 app.get('/api/career/models',async(_req,res)=>{try{const reply=await fetch('http://127.0.0.1:11434/api/tags',{signal:AbortSignal.timeout(3000)});if(!reply.ok)throw Error();const data=await reply.json();const models=(data.models||[]).map(m=>m.name).filter(n=>typeof n==='string');if(state.careerAI.provider==='ollama'&&!state.careerAI.model&&models.length){state.careerAI.model=models[0];save();}res.json({available:true,models});}catch{res.json({available:false,models:[]});}});
 app.get('/api/career',(_req,res)=>res.json({config:config(),chat:state.careerChat}));
 app.post('/api/career/config',(req,res)=>{
  if(controller)throw Error('Сначала остановите генерацию.');const provider=['local','ollama','openai','gemini'].includes(req.body.provider)?req.body.provider:'local',model=String(req.body.model||'').trim();
  if(provider!=='local'&&!/^[a-zA-Z0-9_.:/-]{1,150}$/.test(model))throw Error('Укажите корректное имя модели.');
  if(['openai','gemini'].includes(provider)){if(req.body.clearKey)keys[provider]='';else if(req.body.apiKey){const next=String(req.body.apiKey).trim();if(next.length>512||/[\r\n]/.test(next))throw Error('Укажите корректный API key.');keys[provider]=next;}}
  state.careerAI={provider,model,consent:['openai','gemini'].includes(provider)&&req.body.consent===true};save();res.json(config());
 });
 app.post('/api/career/reset',(_req,res)=>{if(controller)throw Error('Сначала остановите генерацию.');state.careerChat={messages:[],job:null,cvHash:null};save();res.json({ok:true});});
 app.post('/api/career/stop',(_req,res)=>{controller?.abort();res.json({ok:true});});
 app.post('/api/career/message',async(req,res)=>{
  if(controller)throw Error('Сначала дождитесь ответа или остановите генерацию.');
  if(!state.cv?.text)throw Error('Сначала загрузите CV.');
  const message=String(req.body.message||'').trim();if(!message||message.length>20000)throw Error('Сообщение должно содержать от 1 до 20000 символов.');
  // Fail before fetching any page or storing a user message if the AI is not configured.
  ready();
  controller=new AbortController();const current=controller;
  try{
   const digest=cvHash(state.cv.text),previous=state.careerChat.cvHash&&state.careerChat.cvHash!==digest?{messages:[],job:null}:state.careerChat;
   if(/^http:\/\/\S+$/.test(message))throw Error('Используйте публичную HTTPS-ссылку или вставьте описание вакансии.');
   const url=message.match(/^https:\/\/\S+$/)?.[0];let job=previous.job;
   if(req.body.jobId){const found=state.jobs.find(j=>j.id===req.body.jobId);if(!found)throw Error('Вакансия не найдена.');job=found.description?{title:found.title,company:found.company,description:found.description,salaries:found.salaries,url:found.url}:await vacancyFromURL(found.originalUrl||found.url);job={...job,title:job.title||found.title,company:job.company||found.company,salaries:job.salaries?.length?job.salaries:found.salaries};if(job.active===false){found.active=false;save();}}
   else if(url)job=await vacancyFromURL(url);
   else if(!job||req.body.newVacancy)job={title:message.split('\n')[0].slice(0,200),description:message,salaries:[],fetchedAt:null};
   if(current.signal.aborted)throw Error('Генерация остановлена или превышено время ожидания.');
   const user={id:crypto.randomUUID(),role:'user',content:message,at:new Date().toISOString()};
   const changed=!!req.body.jobId||!!url||!!req.body.newVacancy||!previous.job;
   const history=changed?[user]:[...previous.messages,user];
   const answer=state.careerAI.provider==='local'?localCareer(state.cv.text,job,state.profile,state.settings,message,req.body.language):await generate(buildCareerMessages(state.cv.text,job,history),state.careerAI,keys[state.careerAI.provider],AbortSignal.any([current.signal,AbortSignal.timeout(240000)]));
   if(current.signal.aborted)throw Error('Генерация остановлена или превышено время ожидания.');
   const assistant={id:crypto.randomUUID(),role:'assistant',content:answer,provider:state.careerAI.provider,model:state.careerAI.model,at:new Date().toISOString()};
   state.careerChat={cvHash:digest,job,messages:[...history,assistant].slice(-100)};save();log('Карьерный чат: ответ сохранён.');res.json({chat:state.careerChat});
  }finally{if(controller===current)controller=null;}
 });
 const stop=()=>controller?.abort();
 stop.letter=async job=>{if(state.careerAI.provider!=='gemini')return null;if(controller)throw Error('Сначала дождитесь ответа или остановите генерацию.');ready();if(!state.cv?.text)throw Error('Сначала загрузите CV.');controller=new AbortController();const current=controller;try{const messages=buildCareerMessages(state.cv.text,job,[{role:'user',content:'Write ONLY a ready-to-send cover letter for this vacancy in its language. Use only facts supported by CURRENT CV. No analysis, headings, Markdown fences or interview preparation. Salary only when a single published range is applicable.'}]);messages[0].content+='\nCURRENT TASK: Produce only the cover letter; the broader initial-analysis workflow is not required for this request.';const text=await generate(messages,state.careerAI,keys.gemini,AbortSignal.any([current.signal,AbortSignal.timeout(240000)]));if(current.signal.aborted)throw Error('Генерация остановлена или превышено время ожидания.');if(text.length>15000)throw Error('Письмо слишком длинное. Используйте карьерный чат.');return {text,language:language(job.description||''),skills:matchJob(job,cvKeywords(state.cv.text),state.cv.text).matched,needsReview:true,method:'gemini'};}finally{if(controller===current)controller=null;}};
 const letter=stop.letter;stop.letter=async job=>{try{return await letter(job);}catch(error){error.code='AI_GENERATION_FAILED';throw error;}};
 return stop;
}
