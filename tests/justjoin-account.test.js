import test from 'node:test';import assert from 'node:assert/strict';import {chromium} from 'playwright';
import {offerKey,validateHistory,readHistory,alreadyApplied,requiresAccount} from '../lib/justjoin-account.js';
const url='https://justjoin.it/job-offer/example-qa';
test('account history rejects login, loading and partial results rather than treating them as empty',()=>{
 for(const s of [{loggedIn:false,total:0,links:[]},{loggedIn:true,total:null,links:[]},{loggedIn:true,total:2,links:[url]}])assert.throws(()=>validateHistory(s));
 assert.equal(validateHistory({loggedIn:true,identity:'a@example.invalid',total:0,links:[]}).offers.length,0);
});
test('all historical applications remain blocked, tracking params and trailing slash are normalized',()=>{
 const a=validateHistory({loggedIn:true,identity:'a@example.invalid',total:3,links:[url,url+'/?utm_source=x','https://rocketjobs.pl/job-offer/other']});
 assert.equal(a.offers.length,1);assert.ok(alreadyApplied({url:url+'?tracking=1'},a));assert.ok(alreadyApplied({url:'https://itradar.io/job/x',originalUrl:url},a));assert.equal(alreadyApplied({url:url+'-new'},a),false);assert.equal(offerKey('https://evil.example/job-offer/x'),null);
 assert.equal(requiresAccount({url},{...a,enabled:true}),true);assert.equal(requiresAccount({url},{...a,enabled:false}),false);
 assert.ok(a.accountId&&!a.accountId.includes('@'));assert.equal(a.identity,undefined);
});
test('real browser reads accessible JustJoin counter and requires the complete list',async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});try{const page=await browser.newPage();await page.setContent(`<p>a@example.invalid</p><main><h2>Applications</h2><div role="button">All<span>2</span></div><div><h3>QA</h3><button>Rejected</button><a href="${url}">Show offer</a></div><div><h3>QA2</h3><button>In process</button><a href="${url}-2">Show offer</a></div></main>`);const history=await readHistory(page);assert.equal(history.total,2);assert.equal(history.offers.length,2);assert.ok(alreadyApplied({url},history));await page.locator('a').first().evaluate(el=>el.remove());await assert.rejects(readHistory(page),/не полностью/);}finally{await browser.close();}
});
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';
test('HTTP rejects a historical application before opening any employer page and preserves it across restart',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jobboost-account-http-'));const cv=path.join(dir,'test.txt');fs.writeFileSync(cv,'Local test CV only');
 fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({profile:{name:'Test Candidate',email:'test@example.invalid'},cv:{path:cv,name:'test.txt',text:'Local test CV only'},jobs:[{id:'account-duplicate',url,title:'QA',company:'Test',active:true,city:'Warsaw',status:'new',source:'Just Join IT',sources:['justjoin']}],justjoinAccount:{enabled:false,offers:[url],total:1,syncedAt:new Date().toISOString()}}));
 let child;async function start(){child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'14331',JOB_BOOST_DATA:dir},stdio:'ignore'});for(let i=0;i<100;i++){try{return await(await fetch('http://127.0.0.1:14331/api/state')).json();}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Server not ready');}
 async function stop(){if(child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await exited;}}
 try{let s=await start();assert.equal(s.jobs[0].alreadyApplied,true);const post=p=>fetch('http://127.0.0.1:14331'+p,{method:'POST',headers:{'x-jobboost-token':s.token}});
 const response=await post('/api/jobs/account-duplicate/apply');assert.equal(response.status,400);assert.match((await response.json()).error,/Повтор заблокирован/);const batch=await post('/api/open-batch');assert.equal(batch.status,400);assert.match((await batch.json()).error,/Нет новых/);assert.equal((await fetch('http://127.0.0.1:14331/api/justjoin/sync',{method:'POST'})).status,403);
 await stop();s=await start();assert.equal(s.jobs[0].alreadyApplied,true);assert.equal(s.justjoinAccount.offers,1);
 }finally{await stop();fs.rmSync(dir,{recursive:true,force:true});}
},{timeout:20000});
