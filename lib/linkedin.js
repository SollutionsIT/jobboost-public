import {load} from 'cheerio';
import {getHTML,idFor,matches} from './jobs.js';
export function linkedinSearchURL(settings){
 const url=new URL('https://www.linkedin.com/jobs/search/');
 const words=String(settings.keywords||(['security','qa-security'].includes(settings.category)?'security, cybersecurity, SOC, AppSec, pentest':settings.category==='all'?'':'qa')).split(',').map(x=>x.trim()).filter(Boolean);
 url.searchParams.set('keywords',words.length>1?words.map(w=>'"'+w.replaceAll('"','')+'"').join(' OR '):words[0]||'');
 url.searchParams.set('location',settings.locationScope!=='country'&&settings.city?settings.city+(settings.country==='all'?'':', Poland'):settings.country==='all'?'Worldwide':'Poland');
 return url.href;
}
// Public HTML contract observed on 2026-09-17; no signed-in session is used.
export function parseLinkedin(html){
 const $=load(html),jobs=[],seen=new Set();
 $('.job-search-card').each((_,el)=>{
  const card=$(el),href=card.find('a.base-card__full-link').attr('href');if(!href)return;
  let url;try{url=new URL(href);if(!/(^|\.)linkedin\.com$/.test(url.hostname)||url.protocol!=='https:'||!url.pathname.startsWith('/jobs/view/'))return;}catch{return;}
  url.search='';url.hash='';const title=card.find('.base-search-card__title').text().trim();if(!title)return;
  const providerId=card.attr('data-entity-urn')?.match(/^urn:li:jobPosting:(\d+)$/)?.[1];const id=providerId?'linkedin_'+providerId:idFor(url.href);if(seen.has(id))return;seen.add(id);
  const city=card.find('.job-search-card__location').text().trim();
  jobs.push({id,url:url.href,applyUrl:url.href,source:'LinkedIn',sources:['linkedin'],title,company:card.find('.base-search-card__subtitle').text().trim(),city,locations:[{city}],mode:/\bremote\b|zdaln/i.test(city+' '+title)?'remote':'',level:/\bsenior\b/i.test(title)?'senior':/\bjunior\b/i.test(title)?'junior':/\bmid\b|regular/i.test(title)?'mid':'',skills:[],salaries:[],active:true,status:'new',createdAt:card.find('time').attr('datetime')||null});
 });
 if(!jobs.length){const text=$('body').text();if(/no matching jobs found|no results found|nie znaleziono ofert/i.test(text))return [];throw Error('LinkedIn не предоставил публичные карточки. Возможны вход, ограничение доступа или изменение страницы. Откройте поиск LinkedIn вручную.');}
 return jobs;
}

// Public cards often omit seniority/workplace. Keep unknown values visible for review.
export function matchesLinkedin(job,settings){return matches(job,{...settings,level:job.level?settings.level:'',remoteOnly:job.mode?settings.remoteOnly:false});}
export async function searchLinkedin(settings,onPage,stopped,{fetchHTML=getHTML,maxPages=20,pause=()=>new Promise(r=>setTimeout(r,1200))}={}){
 const seen=new Set();let start=0;
 const note='LinkedIn: загружены доступные публичные вакансии. Уровень и remote, не указанные в карточке, требуют проверки. Полнота каталога не гарантируется.';
 for(let page=0;page<maxPages&&!stopped();page++){
  let html;
  try{const url=new URL(linkedinSearchURL(settings));if(page){url.pathname='/jobs-guest/jobs/api/seeMoreJobPostings/search';url.searchParams.set('start',String(start));}html=await fetchHTML(url.href);
   if(page&&!html.trim())break;
   const jobs=parseLinkedin(html);const fresh=jobs.filter(j=>!seen.has(j.id));if(!fresh.length)break;
   fresh.forEach(j=>seen.add(j.id));start+=jobs.length;
   if(stopped())break;
   onPage(fresh.filter(j=>matchesLinkedin(j,settings)),{loaded:seen.size,total:null,source:'LinkedIn'});
  }catch(error){if(!seen.size)throw error;return {total:seen.size,complete:false,note,error:error.message};}
  if(page+1<maxPages&&!stopped())await pause();
 }
 return {total:seen.size,complete:false,note};
}
