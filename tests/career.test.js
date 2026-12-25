import {localCareer} from '../lib/local-career.js';
import test from 'node:test';import assert from 'node:assert/strict';
import express from 'express';
import {cvKeywords,matchJob} from '../lib/matching.js';
import {buildCareerMessages,generateCareer,vacancyFromURL} from '../lib/career.js';
import {careerRoutes} from '../lib/career-routes.js';
test('CV matching distinguishes languages, detects exclusions and custom skills',()=>{
 const cv='Senior manual QA, API, Postman, JavaScript, Cypress.\nNo Python experience.\nC# and .NET developer.';
 const words=cvKeywords(cv);assert.ok(words.includes('QA'));assert.ok(words.includes('JavaScript'));assert.ok(words.includes('C#'));assert.ok(!words.includes('Java'));assert.ok(!words.includes('Python'));
 const score=matchJob({title:'QA',description:'API testing',skills:['Cypress','Python']},words,cv);assert.deepEqual(score.missing,['Python']);assert.ok(score.matched.includes('Cypress'));assert.equal(score.score,67);assert.equal(score.limited,false);
 assert.equal(matchJob({title:'Unrelated role'},words,cv).score,null);
});
test('Chat context uses supplied prompt and current CV without fabricated evidence',()=>{
 const messages=buildCareerMessages('ONLY CURRENT CV',{description:'VACANCY'},[{role:'user',content:'Question'}]);
 assert.equal(messages[0].role,'system');assert.match(messages[0].content,/only evidence/);assert.match(messages[1].content,/ONLY CURRENT CV/);assert.match(messages[1].content,/VACANCY/);assert.equal(messages.at(-1).content,'Question');
});
test('Ollama adapter uses localhost and returns actual provider content',async()=>{
 let request;const answer=await generateCareer([{role:'user',content:'CV fixture'}],{provider:'ollama',model:'installed-model'},'',undefined,async(url,options)=>{request={url,...options};return new Response(JSON.stringify({message:{content:'PROVIDER TEST RESPONSE'}}));});
 assert.equal(request.url,'http://127.0.0.1:11434/api/chat');assert.equal(request.headers.Authorization,undefined);assert.equal(JSON.parse(request.body).stream,false);assert.equal(answer,'PROVIDER TEST RESPONSE');
});
test('Provider failures, cancellation and empty answers do not produce template success',async()=>{
 const config={provider:'ollama',model:'model'};
 await assert.rejects(generateCareer([],config,'',undefined,async()=>{throw Error();}),/Ollama недоступна/);
 await assert.rejects(generateCareer([],config,'',undefined,async()=>new Response('{}',{status:404})),/404/);
 await assert.rejects(generateCareer([],config,'',undefined,async()=>new Response('{}')),/пустой/);
 const c=new AbortController();c.abort();await assert.rejects(generateCareer([],config,'',c.signal,async()=>{throw Error();}),/остановлена/);
 let called=false;await assert.rejects(generateCareer([],{provider:'openai',model:'model',consent:false},'key',undefined,async()=>{called=true;}),/Подтвердите/);assert.equal(called,false);
});
test('Recommendation routes exclude review, sent, account duplicates and deselected sources',async()=>{
 const state={settings:{sources:['import'],keywords:'no-match',category:'testing'},cv:{text:'Senior QA API Postman'},jobs:[
 {id:'a',source:'import',active:true,status:'new',title:'QA API'},
 {id:'b',source:'import',active:true,status:'review',title:'QA API'},
 {id:'c',source:'import',active:true,status:'sent',title:'QA API'},
 {id:'d',source:'Just Join IT',active:true,status:'new',title:'QA API'},
 {id:'e',source:'import',url:'https://justjoin.it/job-offer/applied',active:true,status:'new',title:'QA API'}
 ],justjoinAccount:{offers:['https://justjoin.it/job-offer/applied'],enabled:true}};
 let saved=0,searched=0;const app=express();app.use(express.json());careerRoutes(app,{state,save:()=>saved++,log:()=>{},searchRecommended:()=>searched++});app.use((e,q,r,n)=>r.status(400).json({error:e.message}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 try{
 const get=async route=>(await fetch(base+route)).json();const post=(route,body={})=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.deepEqual((await get('/api/recommendations')).jobs.map(j=>j.id),['a']);assert.equal((await get('/api/career')).config.provider,'local');
 assert.equal((await post('/api/recommendations/search')).status,200);assert.equal(searched,1);
 assert.equal((await post('/api/career/config',{provider:'ollama',model:'test-model'})).status,200);assert.equal(saved,1);
 const bad=await post('/api/career/message',{message:'http://127.0.0.1/private'});assert.equal(bad.status,400);assert.match((await bad.json()).error,/HTTPS/);assert.equal(state.careerChat.messages.length,0);
 state.careerChat.messages=[{role:'user',content:'persisted'}];await post('/api/career/reset');assert.equal(state.careerChat.messages.length,0);assert.equal(saved,2);
 }finally{await new Promise(r=>server.close(r));}
});

test('Public page fallback removes JustJoin menu and identifies closed offers',async()=>{
 const job=await vacancyFromURL('https://example.invalid/job',async()=>({url:'https://example.invalid/job',html:'<main><h1>QA Engineer</h1>Offers Salaries Calculator Offer expired Job description The role requires manual testing and API testing with SQL. Responsibilities include reviewing requirements, testing releases and reporting defects. Collaborate with the engineering team and verify acceptance criteria. Tech stack Polish C1 28 years</main>'}));
 assert.equal(job.active,false);assert.match(job.description,/manual testing/);assert.ok(!job.description.includes('Calculator'));assert.ok(!job.description.includes('Tech stack'));
 const answer=localCareer('QA API SQL',job,{name:'Test'},{} ,'analyze','en');assert.match(answer,/vacancy is closed/);assert.match(answer,/No single verified salary/);
});

test('Gemini adapter sends system prompt, CV and conversation to the selected model',async()=>{
 let request;const messages=[{role:'system',content:'Rules'},{role:'user',content:'CV and vacancy'},{role:'assistant',content:'Prior answer'},{role:'user',content:'Follow-up'}];
 const answer=await generateCareer(messages,{provider:'gemini',model:'models/gemini-2.5-flash',consent:true},'test-gemini-secret',undefined,async(url,options)=>{request={url,...options};return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'hidden thought',thought:true},{text:'Generated letter'}]}}]}));});
 assert.equal(answer,'Generated letter');assert.equal(request.url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');assert.equal(request.headers['x-goog-api-key'],'test-gemini-secret');assert.ok(!request.url.includes('secret'));assert.equal(request.headers.Authorization,undefined);
 const body=JSON.parse(request.body);assert.equal(body.systemInstruction.parts[0].text,'Rules');assert.deepEqual(body.contents.map(c=>c.role),['user','model','user']);assert.equal(body.contents[0].parts[0].text,'CV and vacancy');
});
test('Gemini validates credentials and rejects HTTP failures, blocks and empty responses',async()=>{
 const config={provider:'gemini',model:'gemini-2.5-flash',consent:true};let calls=0;const fetcher=async()=>{calls++;return new Response('{}');};
 await assert.rejects(generateCareer([],config,'',undefined,fetcher),/Gemini API key/);await assert.rejects(generateCareer([],{...config,consent:false},'test',undefined,fetcher),/Подтвердите/);await assert.rejects(generateCareer([],{...config,model:'../../invalid'},'test',undefined,fetcher),/корректное имя/);assert.equal(calls,0);
 for(const status of [400,403,404,429,503])await assert.rejects(generateCareer([],config,'test',undefined,async()=>new Response('{}',{status})),new RegExp(String(status)));
 await assert.rejects(generateCareer([],config,'test',undefined,async()=>new Response(JSON.stringify({promptFeedback:{blockReason:'SAFETY'}}))),/заблокировала/);
 await assert.rejects(generateCareer([],config,'test',undefined,fetcher),/пустой/);
 const short=await generateCareer([],config,'test',undefined,async()=>new Response(JSON.stringify({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:'Partial'}]}}]})));assert.match(short,/ограничен длиной/);
 const stop=new AbortController();stop.abort();await assert.rejects(generateCareer([],config,'test',stop.signal,async()=>{throw Error();}),/остановлена/);
});
test('Gemini routes isolate keys, persist no secrets, use Gemini for letters and preserve local mode',async()=>{
 const state={settings:{},profile:{name:'Test'},cv:{text:'Manual QA API Postman'},jobs:[],justjoinAccount:{offers:[]}};let disk,requests=[];
 const app=express();app.use(express.json());const manager=careerRoutes(app,{state,save:()=>disk=JSON.stringify(state),log:()=>{},searchRecommended:()=>{},generate:async(messages,config,key)=>{requests.push({messages,config,key});return 'Real adapter boundary test reply';}});app.use((e,q,r,n)=>r.status(400).json({error:e.message}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const post=async(route,body)=>(await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
 try{
 await post('/api/career/config',{provider:'openai',model:'test',apiKey:'openai-test-secret',consent:true});
 let response=await post('/api/career/config',{provider:'gemini',model:'gemini-2.5-flash',consent:true});assert.equal((await response.json()).hasKey,false);
 response=await post('/api/career/message',{message:'QA role and API requirements'});assert.equal(response.status,400);assert.equal(requests.length,0);
 response=await post('/api/career/config',{provider:'gemini',model:'gemini-2.5-flash',apiKey:'gemini-test-secret',consent:true});assert.equal((await response.json()).hasKey,true);assert.ok(!disk.includes('secret'));
 response=await post('/api/career/message',{message:'QA role and API requirements',newVacancy:true});assert.equal(response.status,200);assert.equal((await response.json()).chat.messages[1].content,'Real adapter boundary test reply');assert.equal(requests[0].key,'gemini-test-secret');assert.equal(requests[0].config.provider,'gemini');
 const letter=await manager.letter({title:'QA',description:'The job requires experience with API and testing.'});assert.equal(letter.method,'gemini');assert.equal(letter.needsReview,true);assert.equal(requests[1].key,'gemini-test-secret');assert.match(requests[1].messages[0].content,/only the cover letter/);
 await post('/api/career/config',{provider:'local',model:''});assert.equal(await manager.letter({}),null);response=await post('/api/career/message',{message:'QA Engineer\nThe role requires experience with API and testing. We are looking for a manual tester.',newVacancy:true});assert.equal(response.status,200);assert.match((await response.json()).chat.messages.at(-1).content,/Local CV-based generator/);assert.equal(requests.length,2);
 await post('/api/career/config',{provider:'gemini',model:'gemini-2.5-flash',clearKey:true,consent:true});response=await fetch(base+'/api/career');assert.equal((await response.json()).config.hasKey,false);await assert.rejects(manager.letter({title:'QA'}),error=>error.code==='AI_GENERATION_FAILED');
 }finally{manager();await new Promise(r=>server.close(r));}
});
