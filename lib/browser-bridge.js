import crypto from 'node:crypto';
export class BrowserBridge {
 constructor(){this.pending=new Map();this.client=null;this.lastSeen=0;this.closed=false;}
 status(){return {connected:!!this.client&&Date.now()-this.lastSeen<15000,profile:this.client?.label||null};}
 connect(id,label){if(this.closed)throw Error('Job Boost выключается.');if(this.status().connected&&this.client.id!==id)throw Error('Подключён другой профиль Chrome. Отключите его сначала.');this.client={id,label:String(label||'Chrome').slice(0,100)};this.lastSeen=Date.now();return this.status();}
 next(id){if(!this.client||this.client.id!==id)throw Error('Подключите расширение Job Boost.');this.lastSeen=Date.now();const items=[...this.pending.values()].filter(p=>!p.delivered);for(const p of items)p.delivered=true;return items.map(({id,type,payload})=>({id,type,payload}));}
 complete(id,result,error){const p=this.pending.get(id);if(!p)return;clearTimeout(p.timer);this.pending.delete(id);error?p.reject(Error(String(error).slice(0,1000))):p.resolve(result);}
 request(type,payload={},timeout=60000){if(this.closed||!this.status().connected)return Promise.reject(Error('Подключите расширение Job Boost в вашем профиле Chrome.'));return new Promise((resolve,reject)=>{const id=crypto.randomUUID();const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('Chrome не ответил. Проверьте расширение Job Boost.'));},timeout);this.pending.set(id,{id,type,payload,resolve,reject,timer,delivered:false});});}
 cancel(){for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('Остановлено пользователем.'));}this.pending.clear();if(this.status().connected)this.request('cancel').catch(()=>{});}
 async shutdown(){this.cancel();if(this.status().connected)await this.request('shutdown',{},3000).catch(()=>{});this.closed=true;this.client=null;}
}
export const bridge=new BrowserBridge();
