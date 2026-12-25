import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';

test('HTTP: Start uses saved jobs; opening interrupts search; drafting never opens account history',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jobboost-flow-'));
 const url='https://justjoin.it/job-offer/flow-fixture';
 const cv=path.join(dir,'test.txt');fs.writeFileSync(cv,'ISOLATED TEST CV ONLY. Manual QA testing with API and Postman.');
 const job={id:'flow',title:'QA Tester',company:'Fixture',city:'Warsaw',country:'PL',active:true,status:'new',url,source:'Just Join IT',sources:['justjoin'],description:'We are looking for a QA tester with API and Postman experience.',detailLoaded:true,salaries:[]};
 fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({profile:{name:'Test Candidate',email:'test@example.invalid'},cv:{name:'test.txt',path:cv,text:fs.readFileSync(cv,'utf8')},jobs:[job],settings:{sources:['justjoin'],browserMode:'personal',limit:1,monitorMinutes:0,salaryOnly:false},justjoinAccount:{enabled:true,total:0,offers:[]}}));
 const preload=path.join(dir,'network.mjs');
 fs.writeFileSync(preload,`import dns from 'node:dns/promises';dns.lookup=async()=>[{address:'203.0.113.10',family:4}];
 const original=globalThis.fetch;globalThis.fetch=async(input,options={})=>{
  const url=String(input);if(!url.startsWith('https:'))return original(input,options);
  if(url.includes('/api/candidate-api/offers')){await new Promise((resolve,reject)=>{options.signal.addEventListener('abort',()=>reject(new Error('fixture aborted')),{once:true});});}
  if(url.includes('/job-offer/'))return new Response('<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:'QA Tester',hiringOrganization:{name:'Fixture'},jobLocation:{address:{addressLocality:'Warsaw',addressCountry:'PL'}},description:'We are looking for a QA tester with API and Postman experience.'})+'</script>');
  throw Error('Unexpected external network call '+url);
 };`);
 const child=spawn(process.execPath,['--import',preload,'server.js'],{env:{...process.env,PORT:'14335',JOB_BOOST_DATA:dir},stdio:'ignore'});
 const base='http://127.0.0.1:14335';let s,timer;const types=[];
 try{
  for(let i=0;i<100;i++){try{s=await(await fetch(base+'/api/state')).json();break;}catch{}await new Promise(r=>setTimeout(r,50));}assert.ok(s);
  const clientId='11111111-1111-4111-8111-111111111111';
  const post=(url,data={})=>fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json','x-jobboost-token':s.token},body:JSON.stringify(data)});
  // Preparing a letter must work before the personal Chrome is connected.
  assert.equal((await post('/api/jobs/flow/prepare')).status,200);
  assert.equal((await post('/api/browser/connect',{clientId,label:'Fixture'})).status,200);
  let polling=false;
  timer=setInterval(async()=>{if(polling)return;polling=true;try{const commands=await(await fetch(base+'/api/browser/next?client='+clientId,{headers:{'x-jobboost-token':s.token}})).json();for(const c of commands){types.push(c.type);const result=c.type==='history'?{loggedIn:true,identity:'test@example.invalid',total:0,links:[]}:c.type==='inspect'?{surface:true,url,fields:[],frameId:0,task:c.id}:c.type==='fill'?{identityFilled:true,uploaded:true,unknown:[]}:{tabId:1};await post('/api/browser/result',{clientId,id:c.id,result});}}finally{polling=false;}},15);
  assert.equal((await post('/api/settings',{settings:{browserMode:'dedicated',justjoinBrowserMode:'personal'}})).status,200);
  assert.equal((await post('/api/justjoin/sync')).status,200);assert.deepEqual(types,['history']);types.length=0;
  assert.equal((await post('/api/settings',{settings:{browserMode:'personal',justjoinBrowserMode:'personal'}})).status,200);
  assert.equal((await post('/api/start')).status,200);
  for(let i=0;i<150;i++){const state=await(await fetch(base+'/api/state')).json();if(!state.run.active)break;await new Promise(r=>setTimeout(r,30));}
  const after=await(await fetch(base+'/api/state')).json();assert.equal(after.run.active,false);assert.equal(after.jobs[0].status,'ready');assert.deepEqual(types,['history','open','inspect','fill']);
  // Force a long scan. A manual Open must cancel it and fill rather than return 400.
  assert.equal((await post('/api/scan')).status,200);assert.equal((await(await fetch(base+'/api/state')).json()).run.phase,'search');
  const response=await post('/api/jobs/flow/open');assert.equal(response.status,200,await response.text());
  assert.deepEqual(types,['history','open','inspect','fill','open','inspect','fill']);
  const before=types.length;assert.equal((await post('/api/jobs/flow/prepare')).status,200);assert.equal(types.length,before);
  assert.ok((await(await fetch(base+'/api/state')).json()).jobs[0].letter);
 }finally{
  clearInterval(timer);if(child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await exited;}fs.rmSync(dir,{recursive:true,force:true});
 }
},{timeout:20000});

test('ITRadar rate limits end the scan immediately without repeated requests',async()=>{
 const {searchRadar}=await import('../lib/itradar.js');
 const dns=(await import('node:dns/promises')).default;
 const originalFetch=global.fetch,originalLookup=dns.lookup;let calls=0;
 dns.lookup=async()=>[{address:'203.0.113.10',family:4}];
 global.fetch=async()=>{calls++;return new Response('',{status:429});};
 try{await assert.rejects(searchRadar({category:'testing'},()=>{},()=>false),error=>error.loaded===0&&/HTTP 429/.test(error.message));assert.equal(calls,1);}
 finally{global.fetch=originalFetch;dns.lookup=originalLookup;}
});
