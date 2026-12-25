import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {formatChat,copyChat} from '../public/chat-format.js';
function document(){return new JSDOM('').window.document;}
const letter='---\n\n#### Option 2: Cover Letter\n\n> **Subject:** QA application\n>\n> Dear Hiring Team,\n>\n> My experience includes API testing.\n>\n> * **Immediate Value:** Regression testing\n> * **Troubleshooting:** Kibana\n>\n> Kind regards,\n> Alex';
test('saved Markdown cover letter renders and copies with paragraphs and list content',()=>{
 const doc=document(),result=formatChat(letter,doc),el=doc.createElement('div');el.innerHTML=result.html;
 assert.equal(el.querySelector('h4').textContent,'Option 2: Cover Letter');
 assert.equal(el.querySelector('strong').textContent,'Subject:');
 assert.equal(el.querySelectorAll('li').length,2);
 assert.match(result.text,/Subject: QA application\n\nDear Hiring Team,\n\nMy experience/);
 assert.match(result.text,/• Immediate Value: Regression testing\n• Troubleshooting: Kibana/);
 assert.match(result.text,/Kind regards,\nAlex/);
 assert.doesNotMatch(result.text,/####|\*\*|^>|^---/m);
});
test('technical symbols and fenced code are not deleted',()=>{
 const result=formatChat('Experience with C#, C++, **QA** and `a * b`.\n\n```text\n# literal heading\na > b && c * d\n```',document());
 assert.match(result.text,/C#, C\+\+, QA and a \* b/);
 assert.match(result.text,/# literal heading\na > b && c \* d/);
 assert.doesNotMatch(result.text,/```/);
});
test('tables, links and ordered lists remain readable when pasted as plain text',()=>{
 const result=formatChat('3. First\n4. Second\n\n| Skill | Match |\n| --- | --- |\n| API | 90% |\n\n[Company](https://example.com/jobs)',document());
 assert.match(result.text,/3\. First\n4\. Second/);
 assert.match(result.text,/Skill\tMatch\nAPI\t90%/);
 assert.match(result.text,/Company \(https:\/\/example.com\/jobs\)/);
});
test('untrusted model HTML cannot execute scripts, load images or insert app controls',()=>{
 const doc=document(),result=formatChat('<script>alert(1)</script>\n\n<img src="https://example.com/track" onerror="alert(1)"><button data-copy-message="secret">Click</button><svg onload="alert(1)"></svg>\n\n[bad](javascript:alert(1))\n\n<a href="data:text/html,test" style="position:fixed">Data</a>',doc);
 const el=doc.createElement('div');el.innerHTML=result.html;
 assert.equal(el.querySelectorAll('script,img,button,svg,style,iframe,input').length,0);
 assert.equal(el.querySelectorAll('[style],[onerror],[onload],[data-copy-message]').length,0);
 for(const a of el.querySelectorAll('a'))assert.equal(a.getAttribute('href'),null);
 assert.doesNotMatch(result.text,/alert\(1\)/);
});
test('plain clipboard fallback copies cleaned text instead of source Markdown',async()=>{
 let copied;await copyChat(letter,{writeText:async text=>{copied=text;}},document());
 assert.match(copied,/Subject: QA application/);assert.doesNotMatch(copied,/\*\*|####|^>/m);
});
test('rich clipboard contains sanitized HTML and plain text; write rejection falls back',async()=>{
 const doc=document();doc.defaultView.ClipboardItem=class{constructor(data){this.data=data;}};
 let items;await copyChat('**QA**',{write:async value=>{items=value;},writeText:async()=>assert.fail('Unexpected fallback')},doc);
 assert.deepEqual(Object.keys(items[0].data),['text/plain','text/html']);
 assert.equal(items[0].data['text/html'].type,'text/html');
 let plain;await copyChat('**QA**',{write:async()=>{throw Error('Unsupported');},writeText:async value=>{plain=value;}},doc);
 assert.equal(plain,'QA');
});

test('nested list items are pasted on separate indented lines',()=>{
 const result=formatChat('- Parent\n  - Child\n  - Other\n- Next',document());
 assert.match(result.text,/• Parent\n  • Child\n  • Other/);
 assert.match(result.text,/\n• Next/);
});
