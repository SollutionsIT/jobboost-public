import {catalog} from './locales.js';
export const languages=['en','pl','ru','uk'];
export function getSavedLanguage(storage){try{const value=storage?.getItem('jobboost.uiLanguage');return languages.includes(value)?value:'en';}catch{return 'en';}}
export let language=getSavedLanguage(typeof localStorage==='undefined'?null:localStorage);
export function setLanguage(value,storage=typeof localStorage==='undefined'?null:localStorage){language=languages.includes(value)?value:'en';try{storage?.setItem('jobboost.uiLanguage',language);}catch{}return language;}
export function t(key,params=[],lang=language){const text=catalog[key]?.[lang]??catalog[key]?.en??key;return String(text).replace(/\{(\d+)\}/g,(all,index)=>params[index]===undefined?all:String(params[index]));}
// Translate only application-owned messages; upstream error details are preserved.
export function message(text,lang=language){if(!text)return '';if(catalog[text])return t(text,[],lang);
 let m=String(text).match(/^Открыто вакансий: (\d+)$/);if(m)return t('Открыто вакансий: {0}',[m[1]],lang);
 m=String(text).match(/^Статус вакансии: (.*)$/);if(m)return t('Статус вакансии: {0}',[t({new:'Новая',review:'На проверку',ready:'Форма заполнена',sent_manual:'Отправлено вручную',skipped:'Пропущено'}[m[1]]||m[1],[],lang)],lang);
 m=String(text).match(/^Источник вернул HTTP (\d+)$/);if(m)return t('Источник вернул HTTP {0}',[m[1]],lang);
 m=String(text).match(/^Поиск: просмотрено (\d+) записей источников\. В очереди по фильтрам: (\d+)\. (.*)$/s);if(m)return t('Поиск: просмотрено {0} записей источников. В очереди по фильтрам: {1}. {2}',[m[1],m[2],message(m[3],lang)],lang);
 m=String(text).match(/^Поиск: просмотрено (\d+) записей источника\. Подходящих по фильтрам в списке: (\d+)\. (.*)$/s);if(m)return t('Поиск: просмотрено {0} записей источника. Подходящих по фильтрам в списке: {1}. {2}',[m[1],m[2],message(m[3],lang)],lang);
 const prefix='Нужны ответы или согласия: ';if(String(text).startsWith(prefix))return t('Нужны ответы или согласия: {0}',[text.slice(prefix.length)],lang);
 return text;
}
export function translateDOM(root=document){root.documentElement?.setAttribute('lang',language);for(const el of root.querySelectorAll('[data-i18n]'))el.textContent=t(el.dataset.i18n);for(const attr of ['title','placeholder','aria-label'])for(const el of root.querySelectorAll(`[data-i18n-${attr}]`))el.setAttribute(attr,t(el.getAttribute(`data-i18n-${attr}`)));}
