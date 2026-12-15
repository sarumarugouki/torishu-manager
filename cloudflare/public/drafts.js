let dbPromise,queue=Promise.resolve();
function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open('torishu-cloudflare-recovery',1);r.onupgradeneeded=()=>r.result.createObjectStore('vault');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function get(key){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('vault'),r=t.objectStore('vault').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function put(key,value,remove=false){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('vault','readwrite');if(remove)t.objectStore('vault').delete(key);else t.objectStore('vault').put(value,key);t.oncomplete=resolve;t.onerror=()=>reject(t.error);});}
export class DraftVault{
 constructor(scope){this.scope=scope;}
 async key(){let k=await get('key:'+this.scope);if(!k){k=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await put('key:'+this.scope,k);}return k;}
 save(value){const text=JSON.stringify(value);queue=queue.catch(()=>{}).then(async()=>{const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await this.key(),new TextEncoder().encode(text));await put('draft:'+this.scope,{iv,data});});return queue;}
 async load(){await queue.catch(()=>{});const r=await get('draft:'+this.scope);if(!r)return null;return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:r.iv},await this.key(),r.data)));}
 clear(){queue=queue.catch(()=>{}).then(()=>put('draft:'+this.scope,null,true));return queue;}
 flush(){return queue;}
}
