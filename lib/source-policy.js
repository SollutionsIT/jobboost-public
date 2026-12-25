export const radarOnly=settings=>settings.sources?.length===1&&settings.sources[0]==='itradar';
export function isJustJoinURL(value){try{return /(^|\.)justjoin\.it$/i.test(new URL(value).hostname);}catch{return false;}}
export function isJustJoinJob(job){return job.source==='Just Join IT'||job.sources?.includes('justjoin')||/justjoin/i.test(String(job.provider||'').replace(/[^a-z]/gi,''))||[job.url,job.originalUrl,job.applyUrl].some(isJustJoinURL);}
export function assertDestination(url,settings){if(radarOnly(settings)&&isJustJoinURL(url)){const error=Error('ITRadar: переход на Just Join IT исключён настройками источника.');error.code='SOURCE_EXCLUDED';throw error;}}
