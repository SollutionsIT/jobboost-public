import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export const dataDir=path.resolve(process.env.JOB_BOOST_DATA||path.join(import.meta.dirname,'..','data'));
fs.mkdirSync(dataDir,{recursive:true,mode:0o700});
const file=path.join(dataDir,'state.json'),journal=path.join(dataDir,'events.jsonl');
export const defaults={profile:{name:'',firstName:'',lastName:'',email:'',phone:'',linkedin:'',answers:[],remember:true},settings:{browserMode:'personal',sources:['itradar','justjoin'],salaryOnly:true,keywords:'',category:'all',country:'PL',locationScope:'country',city:'',remoteOnly:false,level:'',contract:'b2b',salaryPoint:'max',mode:'review',tabBatchSize:25,limit:10,monitorMinutes:0},justjoinAccount:{enabled:false,offers:[],syncedAt:null,total:0},cv:null,jobs:[],events:[],lastScan:null};
let loaded=structuredClone(defaults);
if(fs.existsSync(file)){
 try{loaded=JSON.parse(fs.readFileSync(file,'utf8'));}
 catch(error){if(!fs.existsSync(file+'.bak'))throw error;loaded=JSON.parse(fs.readFileSync(file+'.bak','utf8'));fs.copyFileSync(file,file+'.damaged-'+Date.now());console.error('Recovered state from state.json.bak; damaged file preserved.');}
}
export const state={...structuredClone(defaults),...loaded};
if(state.cv?.path){const localCV=path.join(dataDir,'uploads',path.basename(state.cv.path));if(fs.existsSync(localCV))state.cv.path=localCV;}
state.justjoinAccount={...defaults.justjoinAccount,...state.justjoinAccount};
state.profile={...defaults.profile,...state.profile};state.settings={...defaults.settings,...state.settings};if(!loaded.settings?.locationScope)state.settings.locationScope=state.settings.city?'city':'country';
const eventKey=e=>e.id||JSON.stringify([e.at,e.message,e.type,e.jobId]);
const events=new Map((state.events||[]).map(e=>[eventKey(e),e]));
if(fs.existsSync(journal))for(const line of fs.readFileSync(journal,'utf8').split('\n')){if(!line.trim())continue;try{const e=JSON.parse(line);events.set(eventKey(e),e);}catch{console.error('Ignored incomplete event journal line; other events retained.');}}
state.events=[...events.values()].sort((a,b)=>b.at.localeCompare(a.at));
for(const j of state.jobs){
 if(j.status==='sending')j.status='uncertain';
 if(j.status==='sent_manual'){j.status='sent';j.confirmationSource='user';}
}
function durableWrite(target,text){const fd=fs.openSync(target,'w',0o600);try{fs.writeFileSync(fd,text);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
export function save(){
 const persisted={...state,profile:state.profile.remember?state.profile:defaults.profile};
 const tmp=file+'.tmp';durableWrite(tmp,JSON.stringify(persisted,null,2));
 if(fs.existsSync(file)){
  // Never replace a valid recovery copy with a corrupt snapshot.
  try{JSON.parse(fs.readFileSync(file,'utf8'));fs.copyFileSync(file,file+'.bak');}catch{}
 }
 fs.renameSync(tmp,file);
}
export function log(message,type='info',jobId){
 if(!fs.existsSync(journal))durableWrite(journal,state.events.slice().reverse().map(e=>JSON.stringify(e)+'\n').join(''));
 const event={id:crypto.randomUUID(),at:new Date().toISOString(),message,type,jobId};
 const fd=fs.openSync(journal,'a',0o600);try{fs.writeFileSync(fd,JSON.stringify(event)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 state.events.unshift(event);save();
}
