import {countryMatches} from './location.js';
import {assertDestination} from './source-policy.js';
import { load } from 'cheerio';
import { createHash } from 'node:crypto';
import dns from 'node:dns/promises';
export const idFor = url => createHash('sha256').update(url).digest('hex').slice(0,20);
export const plain = html => load(String(html || '').replace(/<\/(p|li|div|h[1-6])>/gi,'$&\n')).text().trim();
export function isPublicIP(ip) {
 if(ip.includes(':')) return !/^(::|fc|fd|fe[89ab]|ff|2001:db8)/i.test(ip);
 const p=ip.split('.').map(Number);return p.length===4 && ![0,10,127].includes(p[0]) && !(p[0]===169&&p[1]===254) && !(p[0]===172&&p[1]>=16&&p[1]<=31) && !(p[0]===192&&p[1]===168) && !(p[0]===100&&p[1]>=64&&p[1]<=127) && p[0]<224;
}
export async function publicURL(value) {
 const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port && u.port!=='443')throw Error('Нужна публичная HTTPS-ссылка без пароля и нестандартного порта.');
 const ips=await dns.lookup(u.hostname,{all:true});if(!ips.length||ips.some(x=>!isPublicIP(x.address)))throw Error('Локальные и служебные адреса запрещены.');return u;
}
const requests=new Set();
export function abortRequests(){for(const controller of requests)controller.abort();requests.clear();}
export async function getHTML(url,options={}) {
 const controller=new AbortController();requests.add(controller);try{
 for(let i=0;i<5;i++){
  assertDestination(url,options.sourceSettings||{});const u=await publicURL(url);const r=await fetch(u,{redirect:'manual',headers:{'User-Agent':'Mozilla/5.0 (compatible; JobBoostLocal/1.0)'},...options,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])});
  if([301,302,303,307,308].includes(r.status)){const next=new URL(r.headers.get('location'),u);if(options.redirectTarget){assertDestination(next.href,options.sourceSettings||{});await publicURL(next.href);return next.href;}if(options.method&&options.method!=='GET'&&next.origin!==u.origin)throw Error('Перенаправление API на другой домен запрещено.');url=next.href;continue;}
  if(!r.ok)throw Error(`Источник вернул HTTP ${r.status}`);
  let length=0;const chunks=[];for await(const c of r.body){length+=c.length;if(length>12e6)throw Error('Страница слишком большая.');chunks.push(c);}const html=Buffer.concat(chunks).toString();return options.withURL?{html,url:u.href,cookies:r.headers.getSetCookie()}:html;
 }throw Error('Слишком много перенаправлений.');
 }finally{requests.delete(controller);}
}
export function rscObjects(html) {
 const $=load(html);let flight='';$('script').each((_,e)=>{const t=$(e).text();const m=t.match(/^self\.__next_f\.push\((.*)\)$/s);if(m){try{const a=JSON.parse(m[1]);if(typeof a[1]==='string')flight+=a[1];}catch{}}});
 const out=[];for(const m of flight.matchAll(/[0-9a-f]+:(?=[{[])/g)){const start=m.index+m[0].length;const end=flight.indexOf('\n',start);try{out.push(JSON.parse(flight.slice(start,end<0?undefined:end)));}catch{}}
 return out;
}
function walk(value,visit){if(!value||typeof value!=='object')return;visit(value);for(const v of Object.values(value))if(v&&typeof v==='object')walk(v,visit);}
export function salaryText(s){if(!s || s.from==null && s.to==null)return '';return `${s.from??'?'} – ${s.to??'?'} ${s.currency} / ${s.unit}${s.type?' · '+s.type:''}${s.gross===true?' · brutto':s.gross===false?' · netto':''}`;}
function normalized(o){const url=`https://justjoin.it/job-offer/${o.slug}`;return {id:idFor(url),url,source:'Just Join IT',category:o.category?.key||o.category,country:o.countryCode||o.country||'',title:o.title,company:o.companyName,city:o.city,mode:o.workplaceType?.value||o.workplaceType,level:o.experienceLevel?.value||o.experienceLevel,skills:(o.requiredSkills||[]).map(x=>typeof x==='string'?x:x.name),salaries:(o.employmentTypes||[]).filter(x=>x.currencySource==='original').map(x=>({...x,unit:x.unit?.toLowerCase(),from:x.fromPerUnit??x.from,to:x.toPerUnit??x.to})),applyUrl:o.applyUrl||url,status:'new',active:!o.expiredAt||Date.parse(o.expiredAt)>Date.now(),locations:o.locations||o.multilocation||[]};}
export function parseList(html){let page;for(const root of rscObjects(html))walk(root,o=>{if(o.meta?.totalItems!=null&&Array.isArray(o.data)&&o.data.some(x=>x.slug&&x.title))page=o;});if(!page)throw Error('Структура Just Join IT изменилась: список не распознан.');return {jobs:page.data.map(normalized),meta:page.meta};}
export function parseAPI(data){if(!Array.isArray(data.data)||!data.meta||data.meta.totalItems==null)throw Error('Структура API вакансий изменилась.');return {jobs:data.data.map(normalized),meta:data.meta};}
export function normalizeCity(value){return String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/warszawa/g,'warsaw').replace(/krakow|kraków/g,'cracow').replace(/ł/g,'l');}
export function matches(job,settings){const words=String(settings.keywords||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean),title=job.title.toLowerCase();const security=/security|cyber|\bsoc\b|\bsiem\b|\bappsec\b|pentest|penetration|vulnerability|bezpiecze|\biam\b|\bgrc\b/i;const categoryMatches=settings.category!=='security'||job.category==='security'||security.test(title);return job.active&&countryMatches(job,settings.country||'PL')&&categoryMatches&&(!words.length||words.some(w=>w==='qa'?/\bqa\b|test|quality assurance/i.test(title):w==='security'?(security.test(title)||job.category==='security'):title.includes(w)))&&(!(settings.locationScope==='country')&&settings.city?[job.city,...(job.locations||[]).map(l=>l.city||'')].some(c=>normalizeCity(c).includes(normalizeCity(settings.city))):true)&&(!settings.remoteOnly||job.mode==='remote')&&(!settings.level||job.level===settings.level);}
async function searchCategoryJobs(settings,onPage,stopped){let from=0;const seen=new Set();let total=0;for(let page=0;page<50;page++){
 if(stopped())return {total:seen.size,complete:false};const url=`https://justjoin.it/api/candidate-api/offers?${settings.category==='all'?'':settings.category==='security'?'categories=security&':settings.category==='qa-security'?'categories=testing,security&':'categories=testing&'}from=${from}&itemsCount=100`;
 const parsed=parseAPI(JSON.parse(await getHTML(url))); total=parsed.meta.totalItems;const fresh=parsed.jobs.filter(j=>!seen.has(j.id));fresh.forEach(j=>seen.add(j.id));
 if(!fresh.length && page>0)throw Error('Источник повторил страницу; полный список не получен.');
 onPage(fresh.filter(j=>matches(j,settings)),{loaded:seen.size,total});const next=parsed.meta.next?.cursor;
 if(next==null||seen.size>=total)return {total:seen.size,complete:true};if(next<=from)throw Error('Источник не предоставил следующую страницу.');from=next;await new Promise(r=>setTimeout(r,650));
 }return {total:seen.size,complete:false};}
export async function searchJobs(settings,onPage,stopped){
 if(settings.category!=='qa-security')return searchCategoryJobs(settings,onPage,stopped);
 let loaded=0,complete=true;const seen=new Set();for(const category of ['testing','security']){if(stopped())return {total:loaded,complete:false};const result=await searchCategoryJobs({...settings,category},(jobs,progress)=>{const fresh=jobs.filter(j=>!seen.has(j.id));fresh.forEach(j=>seen.add(j.id));onPage(fresh,{...progress,loaded:loaded+progress.loaded,total:null});},stopped);loaded+=result.total;complete=complete&&result.complete;}return {total:loaded,complete};
}
export function parseDetail(html,url){const $=load(html);let ld; $('script[type="application/ld+json"]').each((_,e)=>{try{walk(JSON.parse($(e).text()),o=>{if(o['@type']==='JobPosting')ld=o;});}catch{}});if(!ld)throw Error('На странице нет распознаваемого описания JobPosting. Добавьте ссылку непосредственно на вакансию.');
 let offer;for(const root of rscObjects(html))walk(root,o=>{if(o.slug === new URL(url).pathname.split('/').filter(Boolean).at(-1) && o.title && o.companyName && o.employmentTypes)offer=o;});
 const base=offer?normalized(offer):{id:idFor(url),url,source:new URL(url).hostname,title:ld.title,company:ld.hiringOrganization?.name||'',city:ld.jobLocation?.address?.addressLocality||'',skills:[],salaries:[],applyUrl:url,status:'new',active:true};
 const sal=ld.baseSalary; if(!base.salaries.length&&sal?.value)base.salaries=[{from:sal.value.minValue??sal.value.value,to:sal.value.maxValue??sal.value.value,currency:sal.currency,unit:sal.value.unitText?.toLowerCase(),type:''}];
 const countries=[ld.jobLocation].flat().filter(Boolean).map(x=>x.address?.addressCountry).filter(Boolean).map(x=>typeof x==='string'?x:x.name);
 return {...base,description:plain(ld.description),country:countries.join(', '),validThrough:ld.validThrough||null,active:!ld.validThrough||Date.parse(ld.validThrough)>Date.now(),detailLoaded:true};
}
export async function resolveJobURL(job){
 if(job.originalUrl)return job.originalUrl;if(!job.radarSlug)return job.url;
 const landing='https://itradar.io/o/'+encodeURIComponent(job.radarSlug);
 const session=await getHTML(landing,{withURL:true});
 const cookie=session.cookies.map(c=>c.split(';')[0]).join('; ');
 const destination=await getHTML('https://itradar.io/redirect-job-offer/'+encodeURIComponent(job.radarSlug),{redirectTarget:true,headers:{Cookie:cookie,Referer:landing,'User-Agent':'Mozilla/5.0 (compatible; JobBoostLocal/1.0)'}});
 if(typeof destination!=='string'||!destination.startsWith('https://')||new URL(destination).hostname==='itradar.io')throw Error('ITRadar не предоставил переход к оригиналу. Откройте карточку вручную.');
 await publicURL(destination);return destination;
}
export async function detail(job,settings={}){const target=await resolveJobURL(job);assertDestination(target,settings);const page=await getHTML(target,{withURL:true,sourceSettings:settings});const parsed=parseDetail(page.html,page.url);return {...job,...parsed,skills:parsed.skills?.length?parsed.skills:job.skills||[],id:job.id,status:job.status,source:job.source,provider:job.provider,originalUrl:page.url};}
