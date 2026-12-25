import {getHTML,idFor,matches} from './jobs.js';
// Contract verified against ITRadar's public client on 2026-09-17.
export const ITRADAR_QUERY=`query getJobOfferConnection($where: JobOfferWhere, $orderBy: JobOfferOrderBy, $first: Int, $after: String) {
 jobOfferConnection(where: $where, orderBy: $orderBy, first: $first, after: $after) {
  pageInfo { hasNextPage endCursor }
  edges { cursor node { id slug name active remote seniority jobOfferProviderId jobOfferProvider { id name }
   company { name } locations { name } contractTypes skills { maintainedSkill { id name } }
   salary { min max currency } salaries { contractType min max currency } createdAt lastSeenAt
  } }
 }
}`;
export function radarVariables(settings,after=null){const where={};if(settings.salaryOnly!==false)where.hasSalary=true;if(!['all','security','qa-security'].includes(settings.category))where.roles=['qa'];if(settings.remoteOnly)where.remote=true;if(settings.level)where.seniority=[{junior:'JUNIOR',mid:'REGULAR',senior:'SENIOR'}[settings.level]];return {where,orderBy:{byCreatedAt:'DESC'},first:20,...(after?{after}:{})};}
export function parseRadar(response){if(response.errors?.length)throw Error('ITRadar: '+response.errors.map(x=>x.message).join('; '));const data=response.data?.jobOfferConnection;if(!data||!Array.isArray(data.edges)||typeof data.pageInfo?.hasNextPage!=='boolean')throw Error('ITRadar изменил структуру ответа.');
 const jobs=data.edges.map(({node:o})=>{if(!o?.slug||!o.name)throw Error('ITRadar: карточка без ссылки или названия.');const url='https://itradar.io/redirect-job-offer/'+encodeURIComponent(o.slug);const salaries=o.salaries?.length?o.salaries:o.salary?[o.salary]:[];
 return {id:idFor(url),url,source:'ITRadar',provider:o.jobOfferProvider?.name||o.jobOfferProviderId,title:o.name,company:o.company?.name||'',city:(o.locations||[]).map(l=>l.name).join(', '),locations:(o.locations||[]).map(l=>({city:l.name})),mode:o.remote?'remote':'',level:{JUNIOR:'junior',REGULAR:'mid',SENIOR:'senior'}[o.seniority]||'',skills:(o.skills||[]).map(s=>s.maintainedSkill?.name).filter(Boolean),salaries:salaries.map(s=>({from:s.min,to:s.max,currency:s.currency,type:s.contractType||'',unit:'период не подтверждён',verified:false})),active:o.active===true,status:'new',applyUrl:url,radarId:o.id,radarSlug:o.slug,createdAt:o.createdAt,lastSeenAt:o.lastSeenAt};});return {jobs,pageInfo:data.pageInfo};}
export async function searchRadar(settings,onPage,stopped){let after=null;const seen=new Set(),cursors=new Set();for(let page=0;page<1000;page++){
 if(stopped())return {total:seen.size,complete:false};const body=JSON.stringify({query:ITRADAR_QUERY,variables:radarVariables(settings,after)});
 let parsed;try{parsed=parseRadar(JSON.parse(await getHTML('https://itradar.io/graphql',{method:'POST',headers:{'User-Agent':'Mozilla/5.0 (compatible; JobBoostLocal/1.0)','Content-Type':'application/json'},body})));}catch(e){e.loaded=seen.size;throw e;}

 if(stopped())return {total:seen.size,complete:false};const fresh=parsed.jobs.filter(j=>!seen.has(j.id));fresh.forEach(j=>seen.add(j.id));if(!fresh.length&&parsed.pageInfo.hasNextPage)throw Error('ITRadar повторил страницу; проход не завершён.');
 onPage(fresh.filter(j=>matches(j,settings)),{loaded:seen.size,total:parsed.pageInfo.hasNextPage?null:seen.size,source:'ITRadar',message:''});
 if(!parsed.pageInfo.hasNextPage)return {total:seen.size,complete:true};after=parsed.pageInfo.endCursor;if(!after||cursors.has(after))throw Error('ITRadar: неверный указатель следующей страницы.');cursors.add(after);await new Promise(r=>setTimeout(r,2200));
 }throw Error('ITRadar: достигнут лимит 20 000 записей за один проход. Уточните фильтры.');}
