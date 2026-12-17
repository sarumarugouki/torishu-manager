import test from 'node:test';
import assert from 'node:assert/strict';

const origin='https://torishu-manager-staging.sarumaru-gouki.workers.dev';
const endpoint=origin+'/api/';
async function call(path,options={}){
 const response=await fetch(endpoint+path,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
 const data=await response.json();
 return {status:response.status,data,cache:response.headers.get('cache-control'),cookie:response.headers.get('set-cookie')};
}
function denied(r,status){
 assert.equal(r.status,status,'unexpected HTTP status');
 assert.deepEqual(Object.keys(r.data),['error'],'an access denial must not return business data');
 assert.equal(typeof r.data.error,'string');
 assert.equal(r.cookie,null,'an access denial must not issue a session');
 assert.match(r.cache||'',/no-store/);
}
const post=headers=>({method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:'{}'});
// All candidate tokens and key material below are synthetic and memory-only.
// Never log requests/headers, response config, tokens, passwords, cookies or keys.
// No Firebase user creation, valid-login impersonation or database writes are performed.
test('LIVE: unauthenticated business, finance and membership endpoints reject access',async()=>{
 for(const path of ['me','stores','stores/staging-a/snapshot','stores/staging-a/labor?date=2026-12-17','stores/staging-a/costs','stores/staging-a/members','stores/staging-b/snapshot']){
  denied(await call(path),401);
 }
});
test('LIVE: missing authentication cannot establish an application session',async()=>{
 denied(await call('session',post({})),401);
});
test('LIVE: local fixture identity header is rejected by the public Worker',async()=>{
 denied(await call('session',post({'X-Local-Identity':'owner'})),401);
});
test('LIVE: malformed bearer authentication is rejected',async()=>{
 const candidate=crypto.randomUUID();
 denied(await call('session',post({Authorization:'Bearer '+candidate})),401);
});
test('LIVE: unsigned algorithm-none JWT is rejected',async()=>{
 const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
 const candidate=encode({alg:'none'})+'.'+encode({sub:'synthetic-negative-test'})+'.';
 denied(await call('session',post({Authorization:'Bearer '+candidate})),401);
});
test('LIVE: a JWT with a valid Google key identifier but an incorrect signature is rejected',async()=>{
 const response=await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',{redirect:'error',signal:AbortSignal.timeout(15000)});
 assert.equal(response.status,200,'public Firebase certificates must be available for this negative test');
 const certificates=await response.json(),kid=Object.keys(certificates)[0];
 assert.equal(typeof kid,'string');assert.equal(typeof certificates[kid],'string');
 const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
 const now=Math.floor(Date.now()/1000);
 const header=encode({alg:'RS256',kid,typ:'JWT'});
 const payload=encode({iss:'https://securetoken.google.com/torishu-manager',aud:'torishu-manager',sub:'synthetic-negative-test',iat:now,auth_time:now,exp:now+300});
 const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},false,['sign','verify']);
 const unsigned=header+'.'+payload;
 const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(unsigned));
 const candidate=unsigned+'.'+Buffer.from(signature).toString('base64url');
 denied(await call('session',post({Authorization:'Bearer '+candidate})),401);
});
test('LIVE: an invented application-session cookie is rejected',async()=>{
 const candidate=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex');
 denied(await call('me',{headers:{Cookie:'torishu_session='+candidate}}),401);
});
test('LIVE: cross-origin mutations are refused before any database mutation',async()=>{
 denied(await call('stores/staging-a/changes',post({Origin:'https://example.com'})),403);
});
