import {createHash} from 'node:crypto';
export function accountError(message){const e=Error(message);e.code='ACCOUNT_CHECK_FAILED';return e;}
export const accountURL='https://justjoin.it/profile/applications';
export function offerKey(value){try{const u=new URL(value);if(u.hostname!=='justjoin.it'||!/^\/job-offer\/[^/]+\/?$/.test(u.pathname))return null;return 'https://justjoin.it'+u.pathname.replace(/\/$/,'');}catch{return null;}}
export function validateHistory(snapshot){
 if(!snapshot.loggedIn)throw accountError('JustJoin: войдите в аккаунт в браузере приложения.');
 if(!Number.isSafeInteger(snapshot.total)||snapshot.total<0||snapshot.links.length!==snapshot.total)throw accountError('JustJoin: история загружена не полностью. Отклик остановлен.');
 const offers=[...new Set(snapshot.links.map(offerKey).filter(Boolean))];
 return {offers,total:snapshot.total,accountId:createHash('sha256').update(snapshot.identity||'').digest('hex'),syncedAt:new Date().toISOString()};
}
export async function readHistory(page){
 return validateHistory(await page.evaluate(()=>{
 const main=document.querySelector('main');const heading=main?.querySelector('h2')?.textContent?.trim();
 const buttons=[...(main?.querySelectorAll('button,[role=button]')||[])];const all=buttons.find(b=>/^All\s*\d+$/.test(b.textContent.trim()));
 const links=[...(main?.querySelectorAll('a')||[])].filter(a=>a.textContent.trim()==='Show offer').map(a=>a.href);
 const identity=[...document.querySelectorAll('p')].map(p=>p.textContent.trim()).find(t=>/^\S+@\S+\.\S+$/.test(t));
 return {loggedIn:heading==='Applications'&&!!identity,total:all?Number(all.textContent.replace(/\D/g,'')):null,links,identity};
 }));
}
export function alreadyApplied(job,account){const keys=[job.url,job.applyUrl,job.originalUrl].map(offerKey).filter(Boolean);return keys.some(k=>account?.offers?.includes(k));}
export function requiresAccount(job,account){return !!account?.enabled&&[job.url,job.applyUrl,job.originalUrl].some(offerKey);}
