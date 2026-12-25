import fs from 'node:fs';
import path from 'node:path';
export function runtimeRecord(dataDir,port){return {application:'job-boost-local',pid:process.pid,port,workspace:path.resolve(import.meta.dirname,'..'),dataDir,startedAt:new Date().toISOString()};}
export function writeRuntime(dataDir,record){fs.writeFileSync(path.join(dataDir,'runtime.json'),JSON.stringify(record,null,2),{mode:0o600});}
export function removeRuntime(dataDir){const file=path.join(dataDir,'runtime.json');try{if(JSON.parse(fs.readFileSync(file,'utf8')).pid===process.pid)fs.unlinkSync(file);}catch{}}
