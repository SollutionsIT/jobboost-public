import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {chromium} from 'playwright';
import {fillAndSubmitPage} from '../lib/automation.js';
import {findApplicationSurface,fillApplicationFields,inspectFields} from '../lib/form-fields.js';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jobboost-forms-'));const cv=path.join(dir,'test-cv.txt');fs.writeFileSync(cv,'LOCAL TEST CV — never send to employers');
const state={dataDir:dir,cv:{path:cv},profile:{name:'Test Candidate',email:'test@example.invalid',phone:'+48000000000',answers:[]},settings:{mode:'review',contract:'b2b',salaryPoint:'max'}};
const job=()=>({id:'12345678901234567890',title:'QA',letter:'Test letter',draftNeedsReview:true,salaries:[{from:100,to:120,currency:'PLN',unit:'hour',type:'b2b'}]});
const form=`<form onsubmit="event.preventDefault();document.body.innerHTML='<h1>Thank you for applying</h1>'">
<label>Firstname *<input name="firstName" required></label><label>Surname *<input name="lastName" required></label>
<label>Email *<input name="email" type="email" required></label><label>Phone number<input name="phone"></label>
<fieldset><legend>CV file</legend><label>Add file or drop from your device<input type="file" name="cvFiles" required></label></fieldset>
<label>Cover letter<textarea name="letter"></textarea></label><label>Expected salary PLN per hour<input type="number" name="salary" required></label>
<button type="submit">Send application</button></form>`;
test('production form filling: contact metadata, generic CV label, salary, letter, review and submit',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();await page.setContent(form);const j=job();const result=await fillAndSubmitPage(page,j,state);assert.equal(result.status,'ready');assert.equal(await page.locator('[name=firstName]').inputValue(),'Test');assert.equal(await page.locator('[name=lastName]').inputValue(),'Candidate');assert.equal(await page.locator('[name=email]').inputValue(),state.profile.email);assert.equal(await page.locator('[name=salary]').inputValue(),'120');assert.equal(await page.locator('textarea').inputValue(),'Test letter');assert.equal(await page.locator('input[type=file]').evaluate(e=>e.files.length),1);assert.equal(await page.getByText('Thank you for applying').count(),0);
 // Unknown draft language still allows filling; automatic sending waits for explicit review.
 assert.equal((await fillAndSubmitPage(page,j,{...state,settings:{...state.settings,mode:'auto'}})).status,'review');assert.equal(await page.getByText('Thank you for applying').count(),0);
 j.letterApproved=true;assert.equal((await fillAndSubmitPage(page,j,{...state,settings:{...state.settings,mode:'auto'}})).status,'sent');assert.equal(page.isClosed(),true);assert.ok(fs.existsSync(path.join(dir,'receipts',j.id+'.png')));
 }finally{await browser.close();}
});
test('iframe application, unknown questions and consents do not prevent known field filling',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();await page.setContent('<iframe title="Application"></iframe>');const frame=page.frames()[1];await frame.setContent(form.replace('<button type="submit">','<label>City *<input name="city" required></label><label>I consent<input type="checkbox" required></label><button type="submit">'));
 const j=job(),result=await fillAndSubmitPage(page,j,state);assert.equal(result.status,'review');assert.ok(result.questions.includes('City *'));assert.ok(result.questions.includes('I consent'));assert.equal(await frame.locator('[name=email]').inputValue(),state.profile.email);assert.equal(await frame.locator('input[type=file]').evaluate(e=>e.files.length),1);
 const p={...state.profile,answers:[{question:'City',answer:'Warsaw'},{question:'I consent',answer:'yes'}]};const ready=await fillAndSubmitPage(page,j,{...state,profile:p});assert.equal(ready.status,'ready');
 }finally{await browser.close();}
});
test('repeated Apply buttons reveal delayed form; review mode never clicks final submit',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();await page.setContent('<button onclick="show()">Apply</button><button onclick="show()">Apply</button><main></main>');await page.evaluate(html=>{window.show=()=>setTimeout(()=>document.querySelector('main').innerHTML=html,100);},form);
 const result=await fillAndSubmitPage(page,job(),state);assert.equal(result.status,'ready');assert.equal(await page.getByText('Thank you for applying').count(),0);
 }finally{await browser.close();}
});
test('required radio group selects one saved answer, and extra mandatory attachment stays blocked',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();await page.setContent(form.replace('<button type="submit">','<fieldset><legend>When can you start?</legend><label>Now<input type="radio" name="start" value="now" required></label><label>Two weeks<input type="radio" name="start" value="two" required></label></fieldset><label>Cover letter attachment<input type="file" required></label><button type="submit">'));
 const surface=await findApplicationSurface(page);const result=await fillApplicationFields(surface.scope,job(),{...state,profile:{...state.profile,answers:[{question:'When can you start?',answer:'Two weeks'}]}});assert.equal(await page.locator('input[type=radio]:checked').count(),1);assert.equal(await page.locator('input[type=radio]:checked').inputValue(),'two');assert.deepEqual(result.unknown,['Cover letter attachment']);
 }finally{await browser.close();}
});
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
test('ARIA radio controls use the actual group question and keep consent separate',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();await page.setContent(form.replace('<button type="submit">',`<label for="availability">When can you start? *</label><div role="radiogroup" id="availability" aria-required="true"><div><button type="button" role="radio" aria-label="Now" aria-checked="false" onclick="this.setAttribute('aria-checked','true')">Now</button><input type="radio" aria-hidden="true" name="availability" required></div><div><button type="button" role="radio" aria-label="Two weeks" aria-checked="false" onclick="this.setAttribute('aria-checked','true')">Two weeks</button><input type="radio" aria-hidden="true" name="availability" required></div></div><button type="submit">`));
 const surface=await findApplicationSurface(page);const result=await fillApplicationFields(surface.scope,job(),{...state,profile:{...state.profile,answers:[{question:'When can you start?',answer:'Two weeks'}]}});assert.deepEqual(result.unknown,[]);assert.equal(await page.getByRole('radio',{name:'Two weeks',exact:true}).getAttribute('aria-checked'),'true');assert.equal(await page.getByRole('radio',{name:'Now',exact:true}).getAttribute('aria-checked'),'false');
 }finally{await browser.close();}
});
test('review mode fills current wizard step without advancing; stopped run fills nothing',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();await page.setContent(form.replace('Send application','Next'));const stopped=await fillAndSubmitPage(page,job(),state,{stopped:()=>true});assert.equal(stopped.note,'Остановлено пользователем.');assert.equal(await page.locator('[name=email]').inputValue(),'');const result=await fillAndSubmitPage(page,job(),state);assert.equal(result.note,'Поля заполнены. Проверьте следующий шаг в браузере.');assert.equal(await page.locator('[name=email]').inputValue(),state.profile.email);assert.equal(await page.getByText('Thank you for applying').count(),0);
 }finally{await browser.close();}
});
test('open preview ignores saved auto mode and pauses before both Submit and Next',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();const automatic={...state,settings:{...state.settings,mode:'auto'}};
 for(const caption of ['Send application','Next','Продолжить']){await page.setContent(form.replace('Send application',caption));const j={...job(),letterApproved:true,draftNeedsReview:false};const result=await fillAndSubmitPage(page,j,automatic,{reviewOnly:true});assert.equal(result.status,'ready');assert.equal(await page.locator('[name=email]').inputValue(),state.profile.email);assert.equal(await page.getByText('Thank you for applying').count(),0);assert.equal(page.isClosed(),false);}
 }finally{await browser.close();}
});
test('dismiss a marketing popup, follow Откликнуться, fill and leave application dialog open',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();await page.setContent('<dialog open><p>Subscribe to our newsletter</p><input type="email"><button onclick="this.closest(\'dialog\').remove()">Закрыть</button></dialog><button onclick="show()">Откликнуться</button><main></main>');await page.evaluate(html=>{window.show=()=>document.querySelector('main').innerHTML='<dialog open>'+html+'</dialog>';},form);
 const result=await fillAndSubmitPage(page,job(),state,{reviewOnly:true});assert.equal(result.status,'ready');assert.equal(await page.getByText('Subscribe to our newsletter').count(),0);assert.equal(await page.locator('dialog').count(),1);assert.equal(await page.locator('input[type=file]').evaluate(el=>el.files.length),1);
 }finally{await browser.close();}
});
test('Apply opening another tab fills the new tab and leaves it ready for review',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();await page.setContent('<button onclick="show()">Apply</button>');await page.evaluate(html=>{window.show=()=>{const popup=window.open('about:blank');popup.document.write(html);popup.document.close();};},form);let changed;
 const result=await fillAndSubmitPage(page,job(),state,{reviewOnly:true,pageChanged:p=>changed=p});assert.equal(result.status,'ready');assert.ok(changed);assert.equal(await changed.locator('[name=email]').inputValue(),state.profile.email);assert.equal(await changed.locator('input[type=file]').evaluate(el=>el.files.length),1);assert.equal(await changed.getByText('Thank you for applying').count(),0);
 }finally{await browser.close();}
});

test('Easy Apply contact-only dialog fills saved contacts and pauses before Next',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();await page.setContent('<button aria-label="Easy Apply to QA Engineer at Test" onclick="show()">Easy Apply</button><main></main>');await page.evaluate(()=>{window.show=()=>document.querySelector('main').innerHTML='<div role="dialog"><h2>Apply to Test</h2><label>Email address<input type="email" required></label><label>Mobile phone number<input type="tel" required></label><button onclick="window.advanced=true">Next</button></div>'});const result=await fillAndSubmitPage(page,job(),state,{reviewOnly:true});assert.equal(result.status,'review');assert.equal(await page.locator('input[type=email]').inputValue(),state.profile.email);assert.equal(await page.locator('input[type=tel]').inputValue(),state.profile.phone);assert.equal(await page.evaluate(()=>!!window.advanced),false);assert.equal(await page.getByRole('dialog').count(),1);}finally{await browser.close();}
});

 test('unrelated search form does not hide employer contacts and CV outside a form',async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jobboost-form-outside-'));
 const cv=path.join(dir,'cv.txt');fs.writeFileSync(cv,'LOCAL FIXTURE CV ONLY');
 try{const page=await browser.newPage();await page.setContent('<form><input type="search"></form><main><label>Twoje imię i nazwisko<input name="candidate"></label><label>Email<input type="email"></label><label>CV<input type="file" name="cvFiles"></label></main>');
 const result=await fillAndSubmitPage(page,{id:'fixture',title:'QA',salaries:[]},{profile:{name:'Test Candidate',email:'test@example.invalid',answers:[]},cv:{path:cv},settings:{mode:'review'}},{reviewOnly:true});
 assert.equal(await page.locator('[name=candidate]').inputValue(),'Test Candidate');assert.equal(await page.locator('input[type=email]').inputValue(),'test@example.invalid');assert.equal(await page.locator('input[type=file]').evaluate(e=>e.files[0].name),'cv.txt');assert.equal(result.status,'ready');
 }finally{await browser.close();fs.rmSync(dir,{recursive:true,force:true});}
 });
