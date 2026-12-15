export function validateConnection(c){
 const u=new URL(c.url);if(u.protocol!=='https:'||u.hostname!==c.projectRef+'.supabase.co'||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash||!c.projectRef)throw Error('専用プロジェクトのHTTPS URLとProject Refを確認してください');
 if(c.publishableKey.startsWith('sb_secret_'))throw Error('Secretキーは使用できません');
 if(!c.publishableKey.startsWith('sb_publishable_')){try{const claims=JSON.parse(atob(c.publishableKey.split('.')[1].replaceAll('-','+').replaceAll('_','/')));if(claims.role!=='anon')throw Error();}catch{throw Error('Publishableキーまたはanonキーのみ指定できます');}}
 return u.origin;
}
export class CloudClient{
 #session=null;#generation=0;#refreshPromise=null;
 constructor(config,fetcher=fetch){this.url=validateConnection(config);this.key=config.publishableKey;this.fetcher=fetcher;}
 get user(){return this.#session?.user||null;}
 async #request(path,body,token,method='POST'){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{const r=await this.fetcher(this.url+path,{method,headers:{apikey:this.key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:controller.signal,cache:'no-store',credentials:'omit'});const result=await r.json().catch(()=>null);if(!r.ok){const err=Error(r.status===401?'認証が切れました。再ログインしてください':result?.message||result?.msg||'接続先で処理できませんでした');err.status=r.status;err.code=result?.code;throw err;}return result;}catch(err){if(err.name==='AbortError')throw Error('通信の応答を確認できません。入力を保持しています。同じ内容で再試行するか最新情報を確認してください');throw err;}finally{clearTimeout(timer);}
 }
 async signIn(email,password){const generation=++this.#generation;this.#session=null;const data=await this.#request('/auth/v1/token?grant_type=password',{email,password});if(generation!==this.#generation)throw Error('ログイン操作が取り消されました');this.#session={...data,expiresAt:Date.now()+data.expires_in*1000};return data.user;}
 async #token(){if(!this.#session)throw Error('ログインが必要です');if(Date.now()>this.#session.expiresAt-60000){if(!this.#refreshPromise){const generation=this.#generation,refreshToken=this.#session.refresh_token;const pending=(async()=>{const next=await this.#request('/auth/v1/token?grant_type=refresh_token',{refresh_token:refreshToken});if(generation!==this.#generation)throw Error('セッションは終了しました');this.#session={...next,expiresAt:Date.now()+next.expires_in*1000};})();this.#refreshPromise=pending;pending.finally(()=>{if(this.#refreshPromise===pending)this.#refreshPromise=null;}).catch(()=>{});}await this.#refreshPromise;}if(!this.#session)throw Error('セッションは終了しました');return this.#session.access_token;}
 async rpc(name,args){const generation=this.#generation,token=await this.#token();const result=await this.#request('/rest/v1/rpc/'+name,args,token);if(generation!==this.#generation)throw Error('セッションは終了しました');return result;}
 async rows(table,query=''){const generation=this.#generation,token=await this.#token();const result=await this.#request('/rest/v1/'+table+'?'+query,undefined,token,'GET');if(generation!==this.#generation)throw Error('セッションは終了しました');return result;}
 async invite(args){return this.#request('/functions/v1/admin-users',args,await this.#token());}
 async signOut(){const token=this.#session?.access_token;++this.#generation;this.#session=null;if(token){try{await this.#request('/auth/v1/logout?scope=global',{},token);}catch{throw Error('この端末の認証は消去しましたが、サーバー側ログアウトを確認できません。再接続後に再ログインしてログアウトしてください');}}}
}
