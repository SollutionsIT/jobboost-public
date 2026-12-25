const groups=[
 ['QA',['qa','quality assurance','manual testing','manual tester','testowanie','tester','тестирование']],
 ['API',['api','rest','restful']],['gRPC',['grpc']],['Python',['python']],['Pytest',['pytest']],['Playwright',['playwright']],['Selenium',['selenium']],['Appium',['appium']],['SQL',['sql','postgresql','mysql']],['Docker',['docker']],['Kubernetes',['kubernetes','k8s']],['Git',['git']],['CI/CD',['ci/cd','continuous integration','gitlab ci','github actions','jenkins']],['Linux',['linux']],['Postman',['postman']],['Grafana',['grafana']],['ELK',['elk','kibana','elasticsearch']],['Security',['security','cybersecurity','appsec','bezpieczeństwo']],['Penetration testing',['penetration testing','pentest','burp suite']],['SIEM',['siem','splunk']],['IAM',['iam','identity and access']],['Java',['java']],['JavaScript',['javascript','typescript']],['React',['react']],['AWS',['aws','amazon web services']],['Azure',['azure']],['Mobile',['mobile','android','ios']],['Automation',['automation','automated testing','automatyzacja','test automation']],['Regression',['regression','regresja']],['UAT',['uat','user acceptance']],['iGaming',['igaming','casino','betting']],['CRM',['crm']],['Exploratory testing',['exploratory','eksploracyjne']],['Performance',['performance testing','load testing','jmeter','k6']],['Networking',['networking','tcp/ip','dns','http']],['Agile',['agile','scrum']],['Jira',['jira']],['C++',['c++']],['C#',['c#','.net']]
];
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase();
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function has(text,term){return new RegExp('(^|[^\\p{L}\\p{N}_])'+escape(normalize(term))+'(?=$|[^\\p{L}\\p{N}_])','u').test(text);}
function positive(text){return normalize(text).split(/\n|[.!?]\s+/).filter(line=>!/(?:\b(?:no|not|never|without|brak|bez|nie znam)\b|нет опыта|не работал|не использовал)/i.test(line)).join('\n');}
export function cvKeywords(cv){const text=positive(cv);return groups.filter(([,terms])=>terms.some(term=>has(text,term))).map(([name])=>name);}
export function matchJob(job,keywords,cv=""){
 const title=normalize(job.title),description=normalize(job.description),skills=(job.skills||[]).map(normalize);
 const requirements=new Map();
 for(const [name,terms]of groups){const inSkills=skills.some(s=>terms.some(t=>has(s,t))),inTitle=terms.some(t=>has(title,t)),inDescription=terms.some(t=>has(description,t));if(inSkills||inTitle||inDescription)requirements.set(name,inSkills?3:inTitle?2:1);}
 for(const skill of job.skills||[]){if(String(skill).length<2)continue;if(!groups.some(([,terms])=>terms.some(t=>has(normalize(skill),t))))requirements.set(String(skill),3);}
 const cvText=positive(cv),evidence=new Set(keywords.map(normalize)),matched=[],missing=[];let earned=0,total=0;
 for(const [name,weight]of requirements){total+=weight;if(evidence.has(normalize(name))||has(cvText,name)){earned+=weight;matched.push(name);}else missing.push(name);}
 return {score:total?Math.round(100*earned/total):null,matched,missing,limited:!job.description,requirementCount:requirements.size};
}
