import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';
test('all saved application state and full activity log survive shutdown, restart and source changes',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jobboost-persist-')),base='http://127.0.0.1:14322';let child,state;
 const cv=path.join(dir,'cv.txt');fs.writeFileSync(cv,'Fixture CV content, local only');
 const jobs=Array.from({length:18},(_,i)=>({id:String(i),title:'QA Fixture '+i,company:'Local test',city:'Warsaw',active:true,status:'new',source:'ITRadar',sources:['itradar'],url:'https://example.invalid/job/'+i,salaries:[]}));
 jobs[3].status='sent_manual';
 const events=Array.from({length:510},(_,i)=>({at:new Date(1700000000000+i).toISOString(),message:'Existing event '+i,type:'info',jobId:'0'}));
 fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({jobs,events,cv:{path:cv,name:'cv.txt',text:'QA API Postman manual testing experience. Fixture CV, local only.'},profile:{name:'Test Candidate',email:'test@example.invalid',remember:true},settings:{sources:['itradar'],mode:'review'}}));
 async function start(){child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'14322',JOB_BOOST_DATA:dir},stdio:'ignore'});for(let i=0;i<80;i++){try{state=await(await fetch(base+'/api/state')).json();return;}catch{await new Promise(r=>setTimeout(r,100));}}throw Error('Server did not start');}
 const post=(url,data={})=>fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json','x-jobboost-token':state.token},body:JSON.stringify(data)});
 async function stop(){const exited=new Promise(r=>child.once('exit',r));assert.equal((await post('/api/shutdown')).status,200);await exited;}
 try{
  await start();assert.equal(state.apiVersion,2);assert.equal(state.jobs[3].status,'sent');assert.equal(state.jobs[3].confirmationSource,'user');assert.equal(state.jobs.filter(j=>j.matchesFilter).length,18);
  assert.equal((await post('/api/jobs/0/letter',{letter:'Reviewed letter with QA highlights'})).status,200);
  assert.equal((await post('/api/jobs/0/status',{status:'sent'})).status,200);
  assert.equal((await post('/api/jobs/0/status',{status:'new'})).status,400);
  const confirmed=JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8')).jobs[0];assert.equal(confirmed.status,'sent');assert.ok(confirmed.sentAt);assert.ok(confirmed.confirmedAt);
  assert.equal((await post('/api/jobs/0/status',{status:'sent_manual'})).status,200);
  const reconfirmed=JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8')).jobs[0];assert.equal(reconfirmed.status,'sent');assert.equal(reconfirmed.sentAt,confirmed.sentAt);assert.equal(reconfirmed.confirmedAt,confirmed.confirmedAt);
  assert.equal((await post('/api/jobs/1/status',{status:'skipped'})).status,200);
  assert.equal((await post('/api/jobs/1/status',{status:'new'})).status,200);
  assert.equal((await post('/api/jobs/2/email',{to:'test@example.invalid'})).status,400);
  assert.equal((await post('/api/smtp',{})).status,400);
  const eml=await fetch(base+'/api/jobs/0/eml');assert.equal(eml.status,200);const mail=await eml.text();assert.match(mail,/application\/octet-stream|text\/plain/);assert.match(mail,/cv.txt/);assert.match(mail,/Reviewed letter/);
  assert.equal((await fetch(base+'/api/cv')).status,200);
  assert.equal((await post('/api/settings',{settings:{sources:['linkedin'],tabBatchSize:0}})).status,200);
  let after=await(await fetch(base+'/api/state')).json();assert.equal(after.profile.email,'test@example.invalid');assert.ok(after.events.length>510);assert.equal(after.jobs.filter(j=>j.matchesSource).length,0);assert.equal(after.events.filter(e=>e.jobId==='0').length>=510,true);
  assert.equal((await post('/api/career/config',{provider:'local',model:''})).status,200);
  const chatReply=await post('/api/career/message',{message:'QA Engineer at Fixture Company\nThe role requires experience with API testing and Postman. We are looking for a manual tester with SQL skills.',newVacancy:true,language:'en'});assert.equal(chatReply.status,200);const chat=(await chatReply.json()).chat;assert.equal(chat.messages.length,2);assert.match(chat.messages[1].content,/Local CV-based generator/);assert.match(chat.messages[1].content,/Hello,/);assert.match(chat.messages[1].content,/Postman/);assert.match(chat.messages[1].content,/SQL/);assert.match(chat.messages[1].content,/No single verified salary/);
  const followup=await post('/api/career/message',{message:'salary',language:'en'});assert.equal(followup.status,200);assert.equal((await followup.json()).chat.messages.length,4);
  const ids=after.events.map(e=>e.id||e.message);await stop();await start();assert.equal(state.jobs[0].status,'sent');assert.equal(state.jobs[0].confirmationSource,'user');assert.ok(state.jobs[0].sentAt);assert.ok(state.jobs[0].confirmedAt);assert.equal(state.jobs[0].letter,'Reviewed letter with QA highlights');assert.equal(state.cv.name,'cv.txt');assert.equal(state.settings.tabBatchSize,0);assert.equal(state.profile.email,'test@example.invalid');assert.ok(ids.every(id=>state.events.some(e=>(e.id||e.message)===id)));assert.equal(state.run.active,false);assert.equal(state.monitorScheduled,false);
  const persistedChat=await(await fetch(base+'/api/career')).json();assert.equal(persistedChat.chat.messages.length,4);assert.equal(persistedChat.config.provider,'local');assert.equal(persistedChat.chat.messages[1].content,chat.messages[1].content);
  assert.ok(fs.existsSync(path.join(dir,'events.jsonl')));await stop();
 }finally{if(child?.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await exited;}fs.rmSync(dir,{recursive:true,force:true});}
},{timeout:20000});
