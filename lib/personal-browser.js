import fs from 'node:fs';import path from 'node:path';import {bridge} from './browser-bridge.js';import {publicURL} from './jobs.js';import {assertDestination} from './source-policy.js';import {answerFor} from './writing.js';
export async function personalOpen(job,settings){const url=job.applyUrl||job.url;assertDestination(url,settings);await publicURL(url);return bridge.request('open',{key:job.id,url,settings});}
export async function personalFill(job,state,{stopped,onOpen,save}){
 if(stopped())return {status:'review',note:'Остановлено пользователем.'};await personalOpen(job,state.settings);onOpen(job.id);
 const inspected=await bridge.request('inspect',{key:job.id,settings:state.settings});if(stopped())return {status:'review',note:'Остановлено пользователем.'};
 if(inspected.reason==='expired')return {status:'review',active:false,note:'Вакансия закрыта на JustJoin. Заполнение недоступно.'};
 if(!inspected.surface)return {status:'review',note:'Форма не распознана, находится во встроенном окне или требует входа. Вакансия открыта для ручного завершения.'};
 await publicURL(inspected.url);assertDestination(inspected.url,state.settings);
 const answers={};for(const f of inspected.fields){const a=answerFor(f,state.profile,state.settings,job,job.letter);if(a!=null)answers[f.i]=a;}
 const extension=path.extname(state.cv.path).toLowerCase();const cv={name:state.cv.name,type:{'.pdf':'application/pdf','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','.txt':'text/plain'}[extension]||'application/octet-stream',base64:fs.readFileSync(state.cv.path).toString('base64')};
 const filled=await bridge.request('fill',{key:job.id,settings:state.settings,frameId:inspected.frameId,task:inspected.task,answers,cv,email:state.profile.email});
 if(inspected.providerUpload&&!stopped()){const uploaded=await bridge.request('upload-cv',{key:job.id,settings:state.settings,cv});filled.uploaded=!!uploaded?.uploaded;}
 if(stopped()||filled.stopped)return {status:'review',note:'Остановлено пользователем.'};job.identityFilled=!!filled.identityFilled;job.uploaded=!!filled.uploaded;save();
 if(filled.unknown?.length)return {status:'review',note:'Нужны ответы или согласия: '+filled.unknown.join(' • '),questions:filled.unknown};
 return {status:filled.identityFilled&&filled.uploaded?'ready':'review',note:filled.identityFilled&&filled.uploaded?'Контакты и CV заполнены в личном Chrome. Next и отправку подтвердите вручную.':`Форма открыта: ${filled.identityFilled?'контакты заполнены':'контакты требуют проверки'}, ${filled.uploaded?'CV прикреплено':'CV не прикреплено'}. Проверьте поля перед отправкой.`};
}
