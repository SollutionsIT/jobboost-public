import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
const root=path.resolve(import.meta.dirname,'..');
const dataDir=path.resolve(process.env.JOB_BOOST_DATA||path.join(root,'data'));
const forced=process.argv.includes('--force'),statusOnly=process.argv.includes('--status');
const runtimeFile=path.join(dataDir,'runtime.json');
let record;try{record=JSON.parse(fs.readFileSync(runtimeFile,'utf8'));}catch{}
const port=Number(process.env.PORT||record?.port||4317);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
const base=`http://127.0.0.1:${port}`;
function cmd(pid){try{return execFileSync('ps',['-p',String(pid),'-o','command='],{encoding:'utf8'}).trim();}catch{return '';}}
function cwd(pid){try{return execFileSync('lsof',['-a','-p',String(pid),'-d','cwd','-Fn'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).split('\n').find(x=>x.startsWith('n'))?.slice(1);}catch{return '';}}
function allProcesses(){return execFileSync('ps',['-ax','-o','pid=,command='],{encoding:'utf8'}).split('\n').map(l=>{const m=l.trim().match(/^(\d+)\s+(.+)$/);return m?{pid:Number(m[1]),command:m[2]}:null;}).filter(Boolean);}
function profileProcess(command){const marker=`--user-data-dir=${path.join(dataDir,'browser')}`;const at=command.indexOf(marker);return /(?:Google Chrome|Chromium|chrome|chromium)/.test(command)&&at>=0&&(command.length===at+marker.length||/\s/.test(command[at+marker.length]));}
const ownedServerPids=new Set();
function watcher(p){return /\bnode\b.*--watch\b.*\bserver\.js\b/.test(p.command)&&ownedServerPids.has(p.pid)&&cwd(p.pid)===root;}
function serverProcess(p){return ownedServerPids.has(p.pid)&& /\bnode\b.*(?:^|[ /])server\.js(?:\s|$)/.test(p.command)&&cwd(p.pid)===root;}
function signal(p,sig){if(cmd(p.pid)!==p.command)return;try{process.kill(p.pid,sig);}catch(e){if(e.code!=='ESRCH')throw e;}}
async function health(){try{const r=await fetch(base+'/api/health',{signal:AbortSignal.timeout(1500)});if(!r.ok)return null;const x=await r.json();return x.application==='job-boost-local'&&x.workspace===root&&x.dataDir===dataDir?x:null;}catch{return null;}}
let h=await health();
// Trust a live health identity; a stale runtime file alone must not authorize killing a reused PID.
if(h?.pid)ownedServerPids.add(h.pid);
try{for(const value of execFileSync('lsof',['-nP',`-iTCP:${port}`,'-sTCP:LISTEN','-t'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim().split('\n')){const pid=Number(value);if(pid&&cwd(pid)===root&&/\bnode\b.*[ /]server\.js(?:\s|$)/.test(cmd(pid)))ownedServerPids.add(pid);}}catch{}
for(const pid of [...ownedServerPids]){try{const parent=Number(execFileSync('ps',['-p',String(pid),'-o','ppid='],{encoding:'utf8'}).trim());if(/\bnode\b.*--watch\b.*\bserver\.js\b/.test(cmd(parent))&&cwd(parent)===root)ownedServerPids.add(parent);}catch{}}
let owned=allProcesses().filter(p=>profileProcess(p.command)||watcher(p)||serverProcess(p));
if(statusOnly){console.log(h?'Сервер Job Boost работает.':'HTTP-сервер Job Boost не отвечает.');console.log(`Процессов этого приложения и его браузера: ${owned.length}`);process.exit(owned.length||h?1:0);}
if(h){const r=await fetch(base+'/api/shutdown',{method:'POST',headers:{'Content-Type':'application/json','x-jobboost-token':h.token},body:'{}',signal:AbortSignal.timeout(4000)});if(!r.ok)throw Error('Сервер отказал в остановке.');console.log('Мониторинг и очередь остановлены; сервер закрывает свой браузер.');}
// Old watch-mode launchers can outlive the server. Never target other Node apps.
for(const p of owned.filter(watcher))signal(p,'SIGTERM');
for(let i=0;i<20;i++){await delay(250);if(!await health())break;}
owned=allProcesses().filter(p=>profileProcess(p.command)||watcher(p)||serverProcess(p));
for(const p of owned)signal(p,'SIGTERM');
for(let i=0;i<20;i++){await delay(250);owned=allProcesses().filter(p=>profileProcess(p.command)||watcher(p)||serverProcess(p));if(!owned.length)break;}
if(owned.length&&forced){for(const p of owned)signal(p,'SIGKILL');await delay(400);owned=allProcesses().filter(p=>profileProcess(p.command)||watcher(p)||serverProcess(p));}
if(owned.length||await health()){console.error('Остались процессы Job Boost. Для принудительной остановки: npm run stop:force');process.exitCode=1;}else{console.log('Job Boost полностью остановлен. CV и история сохранены. Личный браузер и другие приложения не затронуты.');}
