import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {LocalD1} from '../local/d1.mjs';
import {seed,verifyLocal} from '../local/fixtures.mjs';
import {dispatch} from '../worker/api.mjs';
import {report} from './fixtures.mjs';

async function setup(count){
 const db=new LocalD1();for(const f of fs.readdirSync('migrations').sort())await db.exec(fs.readFileSync('migrations/'+f,'utf8'));await seed(db);
 // Explicit zero and unknown cost remain distinct, including after read-only requests.
 db.db.prepare("UPDATE product_costs SET amount=0 WHERE store_id='store-a' AND product_id='p0'").run();
 db.db.prepare("UPDATE product_costs SET amount=NULL WHERE store_id='store-a' AND product_id='p1'").run();
 for(const store of ['store-a','store-b'])for(let i=0;i<count;i++){
  const r=report('same-id-'+i,new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
  const header={...r};delete header.items;header.handover=store==='store-b'?'OTHER STORE PRIVATE':'Synthetic handover';
  db.db.prepare('INSERT INTO daily_reports(store_id,id,business_date,status,sample,header,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(store,r.id,r.date,r.status,0,JSON.stringify(header),'owner',1);
  for(const id of ['p2','p0','p1'])db.db.prepare('INSERT INTO report_items(store_id,report_id,product_id,unit,carry,previous,prepared,sold,waste,next,reason,sold_out,note,product_name,product_code) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(store,r.id,id,'本',0,0,10,9,1,0,'架空理由','','',id==='p1'?null:store+' historical '+id,id==='p1'?null:'OLD-'+id);
 }
 let statements=0,returnedRows=0;const original=db.prepare.bind(db);
 db.prepare=q=>{const s=original(q);for(const k of ['first','all','run']){const method=s[k].bind(s);s[k]=async()=>{statements++;const result=await method();returnedRows+=k==='all'?result.results.length:k==='first'&&result?1:0;return result;};}return s;};
 const login=async role=>{const r=await dispatch(new Request('http://localhost/api/session',{method:'POST',headers:{Origin:'http://localhost','X-Local-Identity':role}}),{DB:db},{local:true,verify:verifyLocal});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];};
 const call=async(cookie,store='store-a',offset=0)=>{statements=0;returnedRows=0;const r=await dispatch(new Request('http://localhost/api/stores/'+store+'/snapshot?offset='+offset,{headers:{Cookie:cookie}}),{DB:db},{local:true,verify:verifyLocal});return {status:r.status,body:await r.json(),statements,returnedRows};};
 return {db,login,call};
}
const dump=db=>Object.fromEntries(db.db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name})=>[name,db.db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all()]));
const legacyItems=(db,id)=>db.db.prepare('SELECT i.*,COALESCE(i.product_name,p.name) name,COALESCE(i.product_code,p.code) code FROM report_items i JOIN products p ON p.store_id=i.store_id AND p.id=i.product_id WHERE i.store_id=? AND i.report_id=?').all('store-a',id).map(i=>({productId:i.product_id,code:i.code,name:i.name,unit:i.unit,carry:!!i.carry,previous:i.previous,prepared:i.prepared,sold:i.sold,waste:i.waste,next:i.next,reason:i.reason,soldOut:i.sold_out,note:i.note}));
for(const count of [25,100,365])test(`snapshot ${count} reports: six statements/page, legacy items/order, tenant and data preservation`,async()=>{
 const x=await setup(count);try{const cookie=await x.login('owner'),before=dump(x.db);let offset=0;const actual=[];
 do{const r=await x.call(cookie,'store-a',offset);assert.equal(r.status,200);assert.equal(r.statements,r.body.data.reports.length?6:5);assert.ok(r.body.data.reports.length<=25);
  for(const report of r.body.data.reports){assert.deepEqual(report.items,legacyItems(x.db,report.id));assert.equal(report.handover,'Synthetic handover');}
  assert.equal(r.body.data.products.find(p=>p.id==='p0').cost,0);assert.equal(r.body.data.products.find(p=>p.id==='p1').cost,null);
  actual.push(...r.body.data.reports);offset=r.body.next;
 }while(offset!==null);
 const expected=x.db.db.prepare("SELECT id,business_date FROM daily_reports WHERE store_id='store-a' ORDER BY business_date DESC").all();assert.deepEqual(actual.map(r=>({id:r.id,business_date:r.date})),expected.map(r=>({...r})));assert.equal(new Set(actual.map(r=>r.id)).size,count);assert.deepEqual(dump(x.db),before);
 }finally{x.db.close();}
});
test('snapshot empty/beyond-page and four roles cannot cross tenants',async()=>{const x=await setup(1);try{
 for(const role of ['owner','manager','staff','device']){const c=await x.login(role);assert.equal((await x.call(c)).status,['owner','manager'].includes(role)?200:403);assert.equal((await x.call(c,'store-b')).status,403);}
 const c=await x.login('owner'),empty=await x.call(c,'store-a',25);assert.equal(empty.status,200);assert.deepEqual(empty.body.data.reports,[]);assert.equal(empty.body.next,null);assert.equal(empty.statements,5);
 }finally{x.db.close();}});
