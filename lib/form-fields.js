import {answerFor,normalizeQuestion} from './writing.js';
export const fieldSelector='input, textarea, select, button[role="checkbox"], button[role="radio"], [role="combobox"]';
// Read semantic labels, input metadata and the nearest group; never infer unknown answers.
export async function inspectFields(scope){return scope.locator(fieldSelector).evaluateAll(elements=>elements.map((el,i)=>{
 const clean=x=>String(x||'').replace(/\s+/g,' ').trim();
 const labelled=node=>clean((node?.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>node?.ownerDocument.getElementById(id)?.textContent||'').join(' '));
 const role=el.getAttribute('role');const type=['checkbox','radio','combobox'].includes(role)?role:el.type||el.tagName.toLowerCase();
 const group=el.closest('[role="radiogroup"],fieldset,[role="group"]');
 const groupLabel=labelled(group)||[...el.ownerDocument.querySelectorAll('label[for]')].find(l=>group?.id&&l.htmlFor===group.id)?.textContent||group?.getAttribute('aria-label')||group?.querySelector('legend,h2,h3')?.textContent||'';
 const ownLabel=clean([...el.labels||[]].map(l=>l.textContent).join(' '))||labelled(el)||el.getAttribute('aria-label')||el.getAttribute('placeholder')||el.name||'';
 const sibling=el.parentElement?.querySelector('button[role="checkbox"],button[role="radio"]');
 const native=el.tagName==='BUTTON'?el.parentElement?.querySelector('input'):null;
 return {i,type,providerCV:el.ownerDocument.location.hostname==='justjoin.it'&&el.name==='attachment',label:clean(ownLabel),groupLabel:clean(groupLabel),name:el.name||native?.name||'',id:el.id,autocomplete:el.autocomplete||'',context:clean(groupLabel),required:/\*/.test(ownLabel)||el.required||native?.required||el.getAttribute('aria-required')==='true'||group?.getAttribute('aria-required')==='true',value:el.value||'',checked:el.checked||el.getAttribute('aria-checked')==='true',disabled:el.disabled||el.getAttribute('aria-disabled')==='true',readOnly:el.readOnly,visible:!!(el.offsetWidth||el.offsetHeight||el.getClientRects().length)&&el.getAttribute('aria-hidden')!=='true',duplicate:el.tagName==='INPUT'&&!!sibling&&['radio','checkbox'].includes(type),files:el.files?.length||0,options:el.tagName==='SELECT'?[...el.options].map(o=>({label:o.text,value:o.value})):[]};
}));}
export function isCVField(field){const hint=[field.label,field.name,field.id,field.context].join(' ');return field.providerCV||!/cover.?letter|list motywacyjny|portfolio/i.test(hint)&&/cv|resume|résumé|życiorys|резюме/i.test(hint);}
export async function findApplicationSurface(page){
 const candidates=[];
 for(const frame of page.frames()){
  try{
   const containers=frame.locator('form,[role="dialog"],dialog');
   const scopes=[];for(let i=0;i<await containers.count();i++){const scope=containers.nth(i);if(await scope.isVisible())scopes.push(scope);}
   scopes.push(frame);
   for(const scope of scopes){const fields=await inspectFields(scope);const file=fields.some(f=>f.type==='file'&&!f.disabled);const email=fields.some(f=>f.visible&&(f.type==='email'||/email/i.test(f.name)));const identity=fields.some(f=>f.visible&&/name|imię|nazwisko/i.test(f.label+' '+f.name));const applicationDialog=await scope.locator('h1,h2,h3').allTextContents().then(x=>x.some(t=>/apply|application|aplik|отклик|заявк|contact info/i.test(t)));if(!fields.some(f=>f.type==='password')&&(file||email&&identity||applicationDialog&&fields.some(f=>f.visible&&['email','tel','text','select-one'].includes(f.type))))candidates.push({scope,frame,score:(fields.some(isCVField)?100:0)+(file?30:0)+(email?10:0),fields});}
  }catch(error){if(!frame.isDetached())throw error;}
 }
 return candidates.sort((a,b)=>b.score-a.score)[0]||null;
}
export async function fillApplicationFields(scope,job,state,{stopped=()=>false,save=()=>{}}={}){
 let fields=await inspectFields(scope);const failures=[];
 for(const f of fields){
  if(stopped())break;if(f.disabled||f.readOnly||f.duplicate||f.type==='hidden'||['submit','button','reset'].includes(f.type)||(!f.visible&&f.type!=='file'))continue;
  const el=scope.locator(fieldSelector).nth(f.i);
  try{
   if(f.type==='file'){if(isCVField(f)){if(!f.files)await el.setInputFiles(state.cv.path);job.uploaded=true;}continue;}
   if(f.type==='password')continue;
   const answer=answerFor(f,state.profile,state.settings,job,job.letter);
   if(answer==null||answer==='')continue;
   if(f.type==='checkbox'){if(/^(true|yes|tak|да|так)$/i.test(answer)&&!f.checked)await el.check();else if(/^(false|no|nie|нет|ні)$/i.test(answer)&&f.checked)await el.uncheck();continue;}
   if(f.type==='radio'){
    // Group answer selects exactly one matching option, never every required radio.
    if(normalizeQuestion(answer)===normalizeQuestion(f.label)||String(answer)===f.value)await el.check();continue;
   }
   if(f.value)continue;
   if(f.type==='select-one'){const option=f.options.find(o=>normalizeQuestion(o.label)===normalizeQuestion(answer)||o.value===String(answer));if(option)await el.selectOption(option.value);}
   else if(f.type==='combobox'){
    await el.click();const options=scope.getByRole('option',{name:String(answer),exact:true});if(await options.count()===1)await options.click();else await el.press('Escape');
   }else await el.fill(String(answer));
  }catch{failures.push(f.label||f.name||'Поле без подписи');}
 }
 fields=await inspectFields(scope);const unknown=[...failures];
 for(const f of fields){if(f.disabled||f.readOnly||f.duplicate||f.type==='hidden'||(!f.visible&&f.type!=='file'))continue;
  if(f.type==='password'){unknown.push('Требуется вход в аккаунт');continue;}
  if(!f.required)continue;
  if(f.type==='radio'){if(!fields.some(x=>x.type==='radio'&&(f.name?x.name===f.name:x.groupLabel===f.groupLabel)&&x.checked))unknown.push(f.groupLabel||f.label||f.name);}
  else if(f.type==='checkbox'){if(!f.checked)unknown.push(f.label);}
  else if(f.type==='file'){if(!f.files&&!(isCVField(f)&&job.uploaded))unknown.push(f.label||'Неизвестное вложение');}
  else if(!f.value)unknown.push(f.label||'Поле без подписи');
 }
 if(fields.some(f=>(f.type==='email'||/e-?mail/i.test(f.label+' '+f.name))&&f.value===state.profile.email))job.identityFilled=true;
 if(fields.some(f=>f.type==='file'&&isCVField(f)&&f.files>0))job.uploaded=true;
 save();return {unknown:[...new Set(unknown)],uploaded:job.uploaded===true,identity:job.identityFilled===true};
}
