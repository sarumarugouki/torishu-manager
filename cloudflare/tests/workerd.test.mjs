import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {build} from 'esbuild';import {Miniflare} from 'miniflare';import {seed} from '../local/fixtures.mjs';
test('Actual workerd + D1: migration, roles, save, replay, CAS, tenant, logout',async()=>{
 await build({entryPoints:['local/worker.mjs'],outfile:'build/local.mjs',bundle:true,format:'esm',platform:'neutral'});
 const mf=new Miniflare({workers:[{name:'torishu-local',modules:true,scriptPath:'build/local.mjs',compatibilityDate:'2026-12-01',d1Databases:['DB'],bindings:{RUNTIME_MODE:'local-test'}}]});
 try{const db=await mf.getD1Database('DB');await db.exec(fs.readFileSync('migrations/0001_foundation.sql','utf8'));await seed(db);
 const call=async(path,{cookie,body,who}={})=>{const r=await mf.dispatchFetch('http://localhost/api/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:'http://localhost','Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...(who?{'X-Local-Identity':who}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 assert.equal((await call('stores')).status,401);let owner;
 for(const who of ['owner','manager','staff','device']){const login=await call('session',{body:{},who});assert.equal(login.status,200);if(who==='owner')owner=login.cookie;assert.equal((await call('stores/store-a/snapshot',{cookie:login.cookie})).status,['owner','manager'].includes(who)?200:403);assert.equal((await call('stores/store-a/labor?date=2026-12-14',{cookie:login.cookie})).status,who==='owner'?200:403);}
 assert.equal((await call('stores/store-b/snapshot',{cookie:owner})).status,403);
 const snap=(await call('stores/store-a/snapshot',{cookie:owner})).data;const {report}=await import('./fixtures.mjs');const r=report();const payload={requestId:crypto.randomUUID(),changes:{reports:[{value:r,expected:0}],products:[],deleteReports:[],deleteProducts:[]}};
 let saved=await call('stores/store-a/changes',{cookie:owner,body:payload});assert.equal(saved.status,200,JSON.stringify(saved));assert.equal((await call('stores/store-a/changes',{cookie:owner,body:payload})).status,200);
 const edit=()=>({...payload,requestId:crypto.randomUUID(),changes:{...payload.changes,reports:[{value:{...r,cash:2},expected:1}]}});const rr=await Promise.all([call('stores/store-a/changes',{cookie:owner,body:edit()}),call('stores/store-a/changes',{cookie:owner,body:edit()})]);assert.deepEqual(rr.map(x=>x.status).sort(),[200,409]);
 const backup=(await call('stores/store-a/backup',{cookie:owner})).data;assert.equal((await call('stores/store-a/restore-preview',{cookie:owner,body:{backup}})).status,200);const rev=(await call('stores/store-a/revision',{cookie:owner})).data.revision;const restored=await call('stores/store-a/restore',{cookie:owner,body:{backup,expected:rev,confirm:true,requestId:crypto.randomUUID()}});assert.equal(restored.status,200,JSON.stringify(restored));
 assert.equal((await call('logout',{cookie:owner,body:{}})).status,200);assert.equal((await call('stores',{cookie:owner})).status,401);
 }finally{await mf.dispose();}
});
