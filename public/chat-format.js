import {marked} from './vendor/marked.js';
import createDOMPurify from './vendor/purify.js';

const purifiers=new WeakMap();
// Only text formatting is allowed. Model output cannot load images, run code,
// create forms, set styles or insert application controls.
export function formatChat(content, doc= document){
 let purifier=purifiers.get(doc);
 if(!purifier){purifier=createDOMPurify(doc.defaultView);purifiers.set(doc,purifier);}
 const html=purifier.sanitize(marked.parse(String(content??''),{gfm:true,breaks:true}),{
  ALLOWED_TAGS:['p','br','strong','em','del','h1','h2','h3','h4','h5','h6','ul','ol','li','blockquote','pre','code','hr','a','table','thead','tbody','tr','th','td'],
  ALLOWED_ATTR:['href','title','start'],ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:false
 });
 const container=doc.createElement('div');container.innerHTML=html;
 for(const a of container.querySelectorAll('a')){
  const href=a.getAttribute('href')||'';
  if(!/^(https?:|mailto:)/i.test(href))a.removeAttribute('href');
  a.setAttribute('rel','noopener noreferrer');
 }
 return {html:container.innerHTML,text:chatPlainText(container)};
}

// Read the sanitized structure rather than deleting symbols from the source:
// technical text such as C#, C++, a * b and literal code stays intact.
export function chatPlainText(root){
 function read(node,depth=0){
  if(node.nodeType===3)return node.textContent;
  const tag=node.nodeName.toLowerCase();
  if(tag==='pre')return node.textContent+'\n\n';
  if(tag==='br')return '\n';
  if(tag==='hr')return '\n\n';
  if(tag==='ul'||tag==='ol'){
   let number=Number(node.getAttribute('start'))||1;
   return (depth?'\n':'')+Array.from(node.children).map(li=>{
    const prefix=tag==='ol'?`${number++}. `:'• ';
    const body=Array.from(li.childNodes).map(c=>read(c,depth+1)).join('').trim();
    return '  '.repeat(depth)+prefix+body+'\n';
   }).join('')+'\n';
  }
  if(tag==='tr')return Array.from(node.children).map(c=>read(c,depth).trim()).join('\t')+'\n';
  const text=Array.from(node.childNodes).map(c=>{
   // Markdown emits whitespace between block elements; it is not content.
   if(c.nodeType===3&&!c.textContent.trim()&&/^(div|blockquote|table|thead|tbody)$/.test(tag))return '';
   return read(c,depth);
  }).join('');
  if(tag==='a'){
   const href=node.getAttribute('href');
   return href&&text!==href?`${text} (${href})`:text;
  }
  return text+(/^(p|h[1-6]|blockquote|table)$/.test(tag)?'\n\n':'');
 }
 return read(root).replace(/\n{3,}/g,'\n\n').trim();
}

export async function copyChat(content, clipboard=navigator.clipboard, doc=document){
 const formatted=formatChat(content,doc);
 const Item=doc.defaultView.ClipboardItem;
 if(Item&&clipboard.write){
  try{
   await clipboard.write([new Item({
    'text/plain':new doc.defaultView.Blob([formatted.text],{type:'text/plain'}),
    'text/html':new doc.defaultView.Blob([formatted.html],{type:'text/html'})
   })]);
   return;
  }catch{/* Plain text is supported in more browsers and paste destinations. */}
 }
 await clipboard.writeText(formatted.text);
}
