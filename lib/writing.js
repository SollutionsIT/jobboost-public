import { salaryText } from './jobs.js';
export function language(text){const pl=(text.match(/\b(wymagania|oferujemy|znajomość|praca|pracy|doświadczenie|obowiązki|współpraca|oraz|zespołu|nasz|szukamy|testów)\b/giu)||[]).length;const en=(text.match(/\b(the|with|and|experience|requirements|responsibilities|you|your|our|we|skills)\b/gi)||[]).length;return pl>2&&pl>=en/3?'pl':en>3?'en':'unknown';}
export function selectedSalary(job,settings){const candidates=(job.salaries||[]).filter(s=>s.verified!==false&&(s.from!=null||s.to!=null));const preferred=candidates.filter(s=>s.type===settings.contract);return preferred.length===1?preferred[0]:candidates.length===1?candidates[0]:null;}
export function draft(job,profile,settings,cv){const lang=language(job.description||'');const safeLines=cv.split('\n').filter(l=>! /\b(no|not|without|never|brak|bez|nie znam)\b/i.test(l)).join('\n').toLowerCase();
 const skills=(job.skills||[]).filter(s=>s.length>=2&&safeLines.includes(s.toLowerCase())).slice(0,7);const sal=selectedSalary(job,settings);const salary=salaryText(sal);let text='';
 if(lang==='pl')text=`Dzień dobry,\n\nprzesyłam swoje CV w odpowiedzi na ofertę ${job.title} w ${job.company}.${skills.length?` W moim CV znajdą Państwo doświadczenie związane z: ${skills.join(', ')}. Są to również obszary wskazane w Państwa ogłoszeniu.`:''}\n\nChętnie porozmawiam o wymaganiach tej roli i o tym, jak moje doświadczenie może wesprzeć Państwa zespół.${salary?` Moje oczekiwania finansowe mieszczą się w podanym w ogłoszeniu przedziale: ${salary}.`:''}\n\nPozdrawiam,\n${profile.name}`;
 if(lang==='en')text=`Hello,\n\nI am applying for the ${job.title} position at ${job.company}. ${skills.length?`My CV includes experience with ${skills.join(', ')}, which also feature in your job description. `:''}Please find my CV attached.\n\nI would welcome a conversation about the role and how my experience could support your team.${salary?` My salary expectations are within the advertised range: ${salary}.`:''}\n\nBest regards,\n${profile.name}`;
 return {text,language:lang,skills,salary,method:'local-template',needsReview:lang==='unknown'||!skills.length};}
export const normalizeQuestion=value=>String(value||'').replace(/\*/g,'').trim().toLowerCase().replace(/\s+/g,' ');
export function answerFor(field,profile,settings,job,letter){const key=normalizeQuestion(field.label);const saved=(profile.answers||[]).find(x=>normalizeQuestion(x.question)===key||(field.type==='radio'&&field.groupLabel&&normalizeQuestion(x.question)===normalizeQuestion(field.groupLabel)));if(saved)return saved.answer;
 if(field.salaryBound){const salary=selectedSalary(job,settings),context=field.salaryContext||'';if(!salary||!context.includes(salary.currency)||salary.type==='b2b'&&!/B2B/i.test(context)||salary.unit==='hour'&&!/godzin|hour/i.test(context)||salary.unit==='month'&&!/miesi|month/i.test(context))return null;const value=field.salaryBound==='min'?salary.from:salary.to;return (salary.unit==='hour'||salary.unit==='month')&&Number.isFinite(value)?String(value):null;}
 const metadata=String(field.autocomplete||field.name||'').replace(/[-_]/g,'').toLowerCase();
 if(!['checkbox','radio','file','password'].includes(field.type)){
  const names=String(profile.name||'').trim().split(/\s+/);const known={email:profile.email,name:profile.name,fullname:profile.name,firstname:profile.firstName||names[0],givenname:profile.firstName||names[0],lastname:profile.lastName||names.slice(1).join(' '),familyname:profile.lastName||names.slice(1).join(' '),tel:profile.phone,phone:profile.phone,phonenumber:profile.phone,linkedin:profile.linkedin,message:letter,coverletter:letter};
  if(known[metadata])return known[metadata];
 }
 if(field.type==='checkbox'||field.type==='radio')return null;
 if(field.type==='email'||/^(e-?mail(?: address)?|adres e-?mail)(\s*\*)?$/i.test(key))return profile.email||null;
 if(/^(full name|first and last name|name and surname|(?:twoje )?imię i nazwisko|your name|name|фио|полное имя|ім’я та прізвище|повне ім’я)(\s*\*)?$/i.test(key))return profile.name||null;
 if(/^(first name|firstname|imię|given name|имя|ім’я|ім'я)(\s*\*)?$/i.test(key))return profile.firstName||null;
 if(/^(last name|lastname|surname|nazwisko|family name|фамилия|прізвище)(\s*\*)?$/i.test(key))return profile.lastName||null;
 if(field.type==='tel'||/^(phone|(?:mobile )?phone number|tel\.?\s*kom\.?|mobile|telefon|telefon komórkowy|numer telefonu|номер телефона|номер телефону)(\s*\*)?$/i.test(key))return profile.phone||null;
 if(/^(linkedin|linkedin url|linkedin profile)(\s*\*)?$/i.test(key))return profile.linkedin||null;
 if(/^(cover letter|list motywacyjny|message|wiadomość|сопроводительное письмо|супровідний лист|сообщение|повідомлення)(\s*\*)?$/i.test(key))return letter||null;
 if(/salary|wynagrodzeni|stawk[aeęi]|oczekiwania finansowe/i.test(key)){
  const s=selectedSalary(job,settings);if(!s)return null;
  if(field.type==='number'){
   const currency=new RegExp(`\\b${s.currency}\\b`,'i').test(key);const unit=s.unit==='hour'?/hour|godzin|\/h\b/i.test(key):s.unit==='month'?/month|miesi/i.test(key):s.unit==='year'?/year|rocz/i.test(key):false;
   if(!currency||!unit)return null;const n=settings.salaryPoint==='min'?s.from:settings.salaryPoint==='mid'?(s.from+s.to)/2:s.to;return Number.isFinite(n)?String(n):null;
  }return salaryText(s);
 }return null;}
