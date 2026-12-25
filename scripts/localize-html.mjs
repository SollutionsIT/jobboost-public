// One-time migration helper: annotate only the static interface, never job data.
import fs from 'node:fs';import {load} from 'cheerio';import {catalog} from '../public/locales.js';
const file=new URL('../public/index.html',import.meta.url);const $=load(fs.readFileSync(file,'utf8'));
function walk(node){if(['script','style'].includes(node.name))return;
 if(node.type==='text'){const key=node.data.trim();if(!catalog[key])return;const parent=node.parent;if(parent.attribs?.['data-i18n'])return;const leading=node.data.match(/^\s*/)[0],trailing=node.data.match(/\s*$/)[0];if(parent.children.length===1){$(parent).attr('data-i18n',key).text(catalog[key].en);}else{$(node).replaceWith(leading+$('<span>').attr('data-i18n',key).text(catalog[key].en).toString()+trailing);}return;}
 if(node.attribs)for(const attr of ['title','placeholder','aria-label']){const key=node.attribs[attr];if(catalog[key])$(node).attr('data-i18n-'+attr,key).attr(attr,catalog[key].en);}
 for(const child of [...node.children||[]])walk(child);
}
walk($.root()[0]);$('[data-i18n]').each((_,el)=>{const key=$(el).attr('data-i18n');if(catalog[key])$(el).text(catalog[key].en);});for(const attr of ['title','placeholder','aria-label'])$(`[data-i18n-${attr}]`).each((_,el)=>{const key=$(el).attr('data-i18n-'+attr);if(catalog[key])$(el).attr(attr,catalog[key].en);});$('html').attr('lang','en');$('script[src="/app.js"]').attr('type','module');
if(!$('#ui-language').length)$('.header-right').prepend('<select id="ui-language" class="language-select" aria-label="Interface language" data-i18n-aria-label="Язык интерфейса"><option value="en" lang="en">English</option><option value="pl" lang="pl">Polski</option><option value="ru" lang="ru">Русский</option><option value="uk" lang="uk">Українська</option></select>');
fs.writeFileSync(file,$.html());
