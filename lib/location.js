import fs from 'node:fs';
export const normalizeLocation=v=>String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').trim();
const places=new Set(JSON.parse(fs.readFileSync(new URL('./geo/poland-places.json',import.meta.url))).map(normalizeLocation));for(const name of ['warsaw','cracow','poland','polska','pl'])places.add(name);
export function countryMatches(job,country='PL'){
 if(country==='all')return true;
 const explicit=String(job.country||'').split(/[,;]/).map(normalizeLocation).filter(Boolean);
 if(explicit.length)return explicit.some(x=>['pl','poland','polska'].includes(x));
 return [job.city,...(job.locations||[]).map(l=>l.city||l.name||'')].some(v=>String(v||'').split(/[,;|]/).some(part=>places.has(normalizeLocation(part.replace(/\([^)]*\)/g,'')))));
}
