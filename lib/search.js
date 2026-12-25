import {isJustJoinJob} from './source-policy.js';
import {searchLinkedin,matchesLinkedin} from './linkedin.js';
import {searchJobs,matches} from './jobs.js';
import {searchRadar} from './itradar.js';
export const sourcesFor=j=>j.sources||[j.source==='LinkedIn'||/(^|\.)linkedin\.com$/.test(j.source||'')?'linkedin':j.source==='ITRadar'?'itradar':j.source==='Just Join IT'?'justjoin':'import'];
export function selectedSources(job,settings){const selected=settings.sources||['itradar','justjoin'];return sourcesFor(job).filter(s=>selected.includes(s)&&!(s==='itradar'&&isJustJoinJob(job)));}
export function sourceSelected(job,settings){return selectedSources(job,settings).length>0;}
export function sourceMatches(job,settings){return sourceSelected(job,settings)&&(sourcesFor(job).includes('import')?job.active:sourcesFor(job).includes('linkedin')?matchesLinkedin(job,settings):matches(job,settings));}
export async function searchAll(settings,onPage,stopped){const results=[];let loaded=0;for(const source of settings.sources||['itradar','justjoin']){
 if(stopped())break;try{if(source==='import'){results.push({source,complete:true,total:0});continue;}const search={itradar:searchRadar,justjoin:searchJobs,linkedin:searchLinkedin}[source];if(!search)throw Error('Неизвестный источник вакансий.');const result=await search(settings,(jobs,p)=>onPage(jobs.map(j=>({...j,sources:[source]})),{...p,message:p.message||'',loaded:loaded+p.loaded,total:null}),stopped);loaded+=result.total;results.push({source,...result});}catch(e){if(stopped())break;loaded+=e.loaded||0;results.push({source,complete:false,error:e.message,total:e.loaded||0});}
 }return {total:loaded,complete:!stopped()&&results.length>0&&results.every(x=>x.complete),sources:results};}
export function upsertJob(jobs,incoming,scanAt){const canonical=incoming.originalUrl||incoming.url;let existing=jobs.find(j=>j.id===incoming.id||j.originalUrl===canonical||j.url===canonical);
 // Cross-board copies with identical employer/title/city stay one reviewable entry.
 if(!existing&&incoming.company?.trim()&&!sourcesFor(incoming).includes('linkedin'))existing=jobs.find(j=>!sourcesFor(j).includes('linkedin')&&(j.company||'').trim().toLowerCase()===incoming.company.trim().toLowerCase()&&j.title.trim().toLowerCase()===incoming.title.trim().toLowerCase()&&j.city.trim().toLowerCase()===incoming.city.trim().toLowerCase());
 if(!existing){jobs.push({...incoming,lastSeen:scanAt});return;}
 const sources=[...new Set([...sourcesFor(existing),...sourcesFor(incoming)])];const previous={...existing};Object.assign(existing,incoming,{id:previous.id,url:previous.url,source:previous.source,sources,lastSeen:scanAt});
 for(const key of ['status','letter','note','questions','sentAt','confirmedAt','confirmationSource','receipt','openedAt','description','detailLoaded','country','validThrough','letterApproved','recipient','messageId','draftNeedsReview','language','overlap','originalUrl',...(previous.detailLoaded?['salaries','applyUrl','skills']:[])])if(previous[key]!==undefined)existing[key]=previous[key];
}
