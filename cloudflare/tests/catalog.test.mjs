import {readExcel} from '../public/excel-parser.js';import {verifiedAirWorkbook} from './verified-air-headers.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {LocalD1} from '../local/d1.mjs';import {seed,verifyLocal} from '../local/fixtures.mjs';
import {dispatch} from '../worker/api.mjs';import {sourceRow} from '../public/catalog-model.js';
import {report} from './fixtures.mjs';
async function setup(){const db=new LocalD1();for(const file of fs.readdirSync('migrations').sort())await db.exec(fs.readFileSync('migrations/'+file,'utf8'));await seed(db);
 const call=async(path,cookie,body)=>{const r=await dispatch(new Request('http://localhost/api/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:'http://localhost',...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})}),{DB:db},{local:true,verify:verifyLocal});return{status:r.status,data:await r.json()};};
 const login=async who=>{const r=await dispatch(new Request('http://localhost/api/session',{method:'POST',headers:{Origin:'http://localhost','X-Local-Identity':who}}),{DB:db},{local:true,verify:verifyLocal});return r.headers.get('set-cookie').split(';')[0];};return {db,call,login};}
const source=(id='0001',variationId='')=>sourceRow({externalId:id,variationId,name:'架空の商品',code:'000007',barcode:'0000012345678',price:'120',tax:'内税',priceMode:'通常'});
const payload=(rows=[{source:source(),unit:'本'}])=>({rows,fileHash:'a'.repeat(64),correction:false});
async function apply(x,c,b){const p=await x.call('stores/store-a/catalog-preview',c,b);assert.equal(p.status,200,JSON.stringify(p));return x.call('stores/store-a/catalog-apply',c,{...b,token:p.data.token,requestId:crypto.randomUUID()});}
test('取込: 新規・ゼロ保持・NULL原価・独自設定OFF・再送・変更なし',async()=>{const x=await setup(),c=await x.login('owner'),b=payload(),p=await x.call('stores/store-a/catalog-preview',c,b);
 assert.equal(p.data.rows[0].status,'new');const body={...b,token:p.data.token,requestId:crypto.randomUUID()};assert.equal((await x.call('stores/store-a/catalog-apply',c,body)).status,200);assert.equal((await x.call('stores/store-a/catalog-apply',c,body)).status,200);
 const row=x.db.db.prepare('SELECT * FROM air_catalog').get();assert.equal(row.external_product_id,'0001');assert.equal(JSON.parse(row.source_json).barcode,'0000012345678');
 const product=x.db.db.prepare('SELECT * FROM product_management WHERE product_id=?').get(row.product_id);assert.equal(product.show_in_report,0);assert.equal(product.manage_preparation,0);assert.equal(x.db.db.prepare('SELECT amount FROM product_costs WHERE product_id=?').get(row.product_id).amount,null);
 assert.equal((await x.call('stores/store-a/catalog-preview',c,b)).data.rows[0].status,'unchanged');assert.equal((await apply(x,c,b)).data.alreadyImported,true);assert.equal(x.db.db.prepare('SELECT count(*) n FROM catalog_batches').get().n,1);x.db.close();});
test('取込: バリエーション別ID、同名を統合しない、欠落商品を削除しない',async()=>{const x=await setup(),c=await x.login('owner');assert.equal((await apply(x,c,payload([{source:source('a','v1'),unit:'個'},{source:source('a','v2'),unit:'個'},{source:source('b'),unit:'本'}]))).status,200);
 assert.equal(x.db.db.prepare('SELECT count(*) n FROM air_catalog').get().n,3);assert.equal(new Set(x.db.db.prepare('SELECT product_id FROM air_catalog').all().map(x=>x.product_id)).size,3);
 await apply(x,c,payload([{source:source('a','v1'),unit:'個'}]));assert.equal(x.db.db.prepare('SELECT count(*) n FROM air_catalog').get().n,3);x.db.close();});
test('取込: 再取込でも管理単位・原価・繰越・四フラグ保持、旧日報名を保持',async()=>{const x=await setup(),c=await x.login('owner');const b=payload([{source:source(),linkId:'p0'}]);assert.equal((await apply(x,c,b)).status,200);
 x.db.db.prepare("UPDATE product_management SET show_in_report=0,manage_preparation=1,manage_waste=1,manage_inventory=1 WHERE store_id='store-a' AND product_id='p0'").run();x.db.db.prepare("UPDATE products SET carry=1 WHERE store_id='store-a' AND id='p0'").run();
 const r=report();assert.equal((await x.call('stores/store-a/changes',c,{requestId:crypto.randomUUID(),changes:{reports:[{value:r,expected:0}],products:[],deleteReports:[],deleteProducts:[]}})).status,200);
 const next=payload([{source:{...source(),name:'架空の改名',price:'150'},unit:'kg'}]);assert.equal((await apply(x,c,next)).status,200);
 const snap=(await x.call('stores/store-a/snapshot',c)).data.data,p=snap.products.find(p=>p.id==='p0');assert.equal(p.unit,'本');assert.equal(p.cost,40);assert.equal(p.carry,true);assert.equal(p.showReport,false);assert.equal(p.managePreparation,true);assert.equal(p.manageWaste,true);assert.equal(p.manageInventory,true);assert.equal(snap.reports[0].items[0].name,r.items[0].name);x.db.close();});
test('取込: 未認証・4ロール・店舗・独自項目注入をサーバーで拒否',async()=>{const x=await setup();assert.equal((await x.call('stores/store-a/catalog-preview',null,payload())).status,401);
 for(const role of ['manager','staff','device']){const c=await x.login(role);for(const route of ['catalog-preview','catalog-apply'])assert.equal((await x.call('stores/store-a/'+route,c,payload())).status,403);assert.equal((await x.call('stores/store-a/catalog-history',c)).status,403);}
 const c=await x.login('owner');assert.equal((await x.call('stores/store-b/catalog-preview',c,payload())).status,403);assert.equal((await x.call('stores/store-a/catalog-preview',c,payload([{source:source(),unit:'本',managePreparation:true}]))).status,400);x.db.close();});
test('取込: 未設定単位・不正価格・重複ID・訂正確認・プレビュー競合',async()=>{const x=await setup(),c=await x.login('owner');assert.equal((await x.call('stores/store-a/catalog-preview',c,payload([{source:source()}]))).data.rows[0].status,'review');
 assert.equal((await x.call('stores/store-a/catalog-preview',c,payload([{source:source(),unit:'本'},{source:source(),unit:'本'}]))).status,400);
 assert.equal((await x.call('stores/store-a/catalog-preview',c,payload([{source:{...source(),priceMode:'量り売り'},unit:'本'}]))).data.rows[0].status,'review');
 const b=payload(),preview=await x.call('stores/store-a/catalog-preview',c,b);await apply(x,c,payload([{source:source('other'),unit:'個'}]));assert.equal((await x.call('stores/store-a/catalog-apply',c,{...b,token:preview.data.token,requestId:crypto.randomUUID()})).status,409);
 await apply(x,c,b);await apply(x,c,payload([{source:{...source(),price:'121'},unit:'本'}]));assert.equal((await x.call('stores/store-a/catalog-preview',c,b)).data.rows[0].status,'review');b.correction=true;assert.equal((await apply(x,c,b)).status,200);x.db.close();});
test('取込: 追加テーブルを含むDBバックアップ復元・全外部キー',async()=>{const x=await setup(),c=await x.login('owner');await apply(x,c,payload());const backup=(await x.call('stores/store-a/backup',c)).data;assert.equal(backup.version,2);assert.equal(backup.tables.air_catalog.length,1);assert.equal((await x.call('stores/store-a/restore-preview',c,{backup})).status,200);
 const revision=(await x.call('stores/store-a/revision',c)).data.revision;const restored=await x.call('stores/store-a/restore',c,{backup,expected:revision,confirm:true,requestId:crypto.randomUUID()});assert.equal(restored.status,200,JSON.stringify(restored));assert.deepEqual(x.db.db.prepare('PRAGMA foreign_key_check').all(),[]);x.db.close();});
test('取込: マイグレーション前のcarry・金額・旧管理対象を保持',async()=>{const db=new LocalD1();for(const file of fs.readdirSync('migrations').filter(f=>f<'0004').sort())await db.exec(fs.readFileSync('migrations/'+file,'utf8'));await db.exec("INSERT INTO stores VALUES('s','架空',0); INSERT INTO products VALUES('p','s','001','架空','その他','本',1,0,1,0,1); INSERT INTO product_costs VALUES('s','p',0);");
 await db.exec(fs.readFileSync('migrations/0004_catalog.sql','utf8'));assert.equal(db.db.prepare('SELECT carry FROM products').get().carry,1);assert.equal(db.db.prepare('SELECT show_in_report FROM product_management').get().show_in_report,1);assert.equal(db.db.prepare('SELECT created_at FROM product_management').get().created_at,null);assert.equal(db.db.prepare('SELECT amount FROM product_costs').get().amount,0);db.close();});

test('取込: 同時再送は1回のみ、改変要求ID再利用拒否、同時別取込CAS',async()=>{const x=await setup(),c=await x.login('owner'),b=payload();const preview=await x.call('stores/store-a/catalog-preview',c,b),body={...b,token:preview.data.token,requestId:crypto.randomUUID()};
 const result=await Promise.all([x.call('stores/store-a/catalog-apply',c,body),x.call('stores/store-a/catalog-apply',c,body)]);assert.deepEqual(result.map(x=>x.status),[200,200]);
 assert.equal(x.db.db.prepare('SELECT count(*) n FROM catalog_batches').get().n,1);
 assert.equal((await x.call('stores/store-a/catalog-apply',c,{...body,correction:true})).status,409);
 const a=payload([{source:source('x'),unit:'個'}]),z=payload([{source:source('z'),unit:'個'}]),pa=await x.call('stores/store-a/catalog-preview',c,a),pz=await x.call('stores/store-a/catalog-preview',c,z);
 const rr=await Promise.all([x.call('stores/store-a/catalog-apply',c,{...a,token:pa.data.token,requestId:crypto.randomUUID()}),x.call('stores/store-a/catalog-apply',c,{...z,token:pz.data.token,requestId:crypto.randomUUID()})]);assert.deepEqual(rr.map(r=>r.status).sort(),[200,409]);x.db.close();});

test('取込: 税設定・価格方式の未設定を通常・内税と推測しない',async()=>{const x=await setup(),c=await x.login('owner');for(const extra of [{tax:null},{priceMode:null},{tax:'外税'}]){const r=await x.call('stores/store-a/catalog-preview',c,payload([{source:{...source(),...extra},unit:'本'}]));assert.equal(r.data.rows[0].status,'review');}assert.equal(x.db.db.prepare('SELECT count(*) n FROM air_catalog').get().n,0);x.db.close();});

test('取込: 外部内容が同じでも手動価格との差分を隠さず訂正確認',async()=>{const x=await setup(),c=await x.login('owner'),b=payload();await apply(x,c,b);const p=x.db.db.prepare('SELECT product_id FROM air_catalog').get();x.db.db.prepare('UPDATE product_prices SET amount=999 WHERE product_id=?').run(p.product_id);
 const preview=await x.call('stores/store-a/catalog-preview',c,b);assert.equal(preview.data.rows[0].status,'review');assert.equal(preview.data.rows[0].before.price,999);b.correction=true;assert.equal((await apply(x,c,b)).status,200);assert.equal(x.db.db.prepare('SELECT amount FROM product_prices WHERE product_id=?').get(p.product_id).amount,120);x.db.close();});

test('実見出し→API: 外部原価/表示/旧コードと独自設定の分離・再取込保持',async()=>{
 const vm=await import('node:vm'),context={};vm.createContext(context);vm.runInContext(fs.readFileSync('public/vendor/xlsx.full.min.js','utf8'),context);const X=context.XLSX;
 const w=verifiedAirWorkbook(X),parse=()=>readExcel(X.write(w,{type:'array',bookType:'biff8'}),'synthetic.xls',X);
 const x=await setup(),c=await x.login('owner'),initial=parse();assert.equal(initial.summary.importableCount,3);
 const b=payload(initial.rows.map(r=>({source:r.source,unit:'本'})));assert.equal((await apply(x,c,b)).status,200);
 let snapshot=(await x.call('stores/store-a/snapshot',c)).data,p=snapshot.data.products.find(p=>p.externalId==='SYNTHETIC-PRIVATE-001'&&p.variationId==='v1');assert.ok(p);assert.equal(p.cost,null);assert.equal(p.showReport,false);assert.equal(p.managePreparation,false);assert.equal(p.active,true);
 const own={...p,cost:55,showReport:true,managePreparation:true,manageWaste:true,manageInventory:false,carry:true,active:false};
 const saved=await x.call('stores/store-a/changes',c,{requestId:crypto.randomUUID(),changes:{reports:[],products:[{value:own,expected:snapshot.revisions.products[p.id]}],deleteReports:[],deleteProducts:[]}});
 assert.equal(saved.status,200,JSON.stringify(saved));w.Sheets['商品情報一括編集'].Q5={t:'n',v:121};w.Sheets['商品情報一括編集'].S5={t:'n',v:199};w.Sheets['商品情報一括編集'].X5={t:'s',v:'表示'};
 const again=payload(parse().rows.map(r=>({source:r.source,unit:'kg'})));assert.equal((await apply(x,c,again)).status,200);
 snapshot=(await x.call('stores/store-a/snapshot',c)).data;p=snapshot.data.products.find(v=>v.id===p.id);
 assert.equal(p.price,121);assert.equal(p.cost,55);assert.equal(p.unit,'本');assert.equal(p.showReport,true);assert.equal(p.managePreparation,true);assert.equal(p.manageWaste,true);assert.equal(p.manageInventory,false);assert.equal(p.carry,true);assert.equal(p.active,false);
 const external=x.db.db.prepare('SELECT source_json FROM air_catalog WHERE store_id=? AND product_id=?').get('store-a',p.id);assert.equal(JSON.parse(external.source_json).cost,'199');assert.equal(JSON.parse(external.source_json).code,'000007');assert.notEqual(p.code,'OLD-NOT-CURRENT-0');
 const priorCount=x.db.db.prepare('SELECT count(*) n FROM products').get().n;assert.equal((await apply(x,c,again)).data.alreadyImported,true);assert.equal(x.db.db.prepare('SELECT count(*) n FROM products').get().n,priorCount);x.db.close();
});


test('反映準備: 0004で全既存テーブル・権限・日報・明示0円を保持',async()=>{
 const db=new LocalD1();for(const f of fs.readdirSync('migrations').filter(f=>f<'0004').sort())await db.exec(fs.readFileSync('migrations/'+f,'utf8'));
 await seed({prepare(q){if(q.startsWith('INSERT INTO product_management'))return {bind(){return {async run(){return {success:true};}}}};return db.prepare(q);}});
 const r=report(),header={...r};delete header.items;
 db.db.prepare('INSERT INTO daily_reports(store_id,id,business_date,status,sample,header,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?)').run('store-a',r.id,r.date,r.status,0,JSON.stringify(header),'owner',1);
 const i=r.items[0];db.db.prepare('INSERT INTO report_items VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run('store-a',r.id,i.productId,i.unit,+i.carry,i.previous,i.prepared,i.sold,i.waste,i.next,i.reason,i.soldOut,i.note);
 db.db.prepare("UPDATE product_costs SET amount=0 WHERE store_id='store-a' AND product_id='p0'").run();
 db.db.prepare("INSERT INTO sales_daily VALUES('store-b','2026-12-14','synthetic','received',1234,2,NULL)").run();
 db.db.prepare("INSERT INTO labor_entries VALUES('store-a','synthetic-labor','2026-12-14',NULL,60,1200,'received',NULL)").run();
 const names=db.db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(x=>x.name);
 const before=Object.fromEntries(names.map(t=>[t,db.db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all().map(r=>({...r}))]));
 await db.exec(fs.readFileSync('migrations/0004_catalog.sql','utf8'));
 for(const t of names){let after=db.db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all().map(r=>({...r}));if(t==='report_items')after=after.map(({product_name,product_code,...r})=>{assert.equal(product_name,null);assert.equal(product_code,null);return r;});assert.deepEqual(after,before[t],t);}
 assert.deepEqual(db.db.prepare('PRAGMA foreign_key_check').all(),[]);
 assert.equal(db.db.prepare('SELECT count(*) n FROM product_management').get().n,before.products.length);
 assert.ok(db.db.prepare('SELECT * FROM product_management').all().every(r=>r.show_in_report===1&&r.manage_preparation===0&&r.manage_waste===0&&r.manage_inventory===0));
 assert.equal(db.db.prepare("SELECT amount FROM product_costs WHERE store_id='store-a' AND product_id='p0'").get().amount,0);
 db.db.prepare("INSERT INTO products SELECT 'null-cost',store_id,'NULL-COST','架空NULL原価',category,unit,carry,sort_order,active,sample,revision FROM products WHERE store_id='store-a' AND id='p0'").run();
 db.db.prepare("INSERT INTO product_costs VALUES('store-a','null-cost',NULL)").run();
 assert.equal(db.db.prepare("SELECT amount FROM product_costs WHERE product_id='null-cost'").get().amount,null);db.close();
});
test('反映準備: Ver1.1のDB JSONはVer1.2で非破壊拒否',async()=>{
 const x=await setup(),c=await x.login('owner'),backup=(await x.call('stores/store-a/backup',c)).data;
 backup.version=1;for(const t of ['product_management','catalog_batches','air_catalog'])delete backup.tables[t];
 const {checksum,...raw}=backup;backup.checksum=await (await import('../worker/api.mjs')).hash((await import('../worker/api.mjs')).stable(raw));
 const before=(await x.call('stores/store-a/snapshot',c)).data;
 for(const route of ['restore-preview','restore'])assert.equal((await x.call('stores/store-a/'+route,c,{backup,confirm:true,expected:before.revision,requestId:crypto.randomUUID()})).status,400);
 assert.deepEqual((await x.call('stores/store-a/snapshot',c)).data,before);x.db.close();
});
test('反映準備: 架空71商品を5件分割・応答消失再送・再選択で重複なし',async()=>{
 const x=await setup(),c=await x.login('owner'),base=x.db.db.prepare('SELECT count(*) n FROM products').get().n;
 const bytes=()=>{const p=x.db.db.prepare('PRAGMA page_count').get().page_count,s=x.db.db.prepare('PRAGMA page_size').get().page_size;return p*s;},beforeBytes=bytes();
 const rr=Array.from({length:71},(_,i)=>({source:source('synthetic-71-'+i),unit:'本'}));let requests=0,groups=0;
 for(let start=0;start<rr.length;start+=5){
  const b=payload(rr.slice(start,start+5)),first=await x.call('stores/store-a/catalog-preview',c,b);requests++;assert.ok(first.data.rows.every(r=>r.status==='new'));
  const fresh=await x.call('stores/store-a/catalog-preview',c,b);requests++;
  const body={...b,token:fresh.data.token,requestId:crypto.randomUUID()},saved=await x.call('stores/store-a/catalog-apply',c,body);requests++;assert.equal(saved.status,200);
  if(groups===2){assert.equal((await x.call('stores/store-a/catalog-apply',c,body)).status,200);}
  groups++;
 }
 assert.equal(groups,15);assert.equal(requests,45);assert.equal(x.db.db.prepare('SELECT count(*) n FROM air_catalog').get().n,71);
 assert.equal(x.db.db.prepare('SELECT count(*) n FROM products').get().n,base+71);
 const grown=bytes()-beforeBytes,priorBatches=x.db.db.prepare('SELECT count(*) n FROM catalog_batches').get().n;
 for(let start=0;start<rr.length;start+=5){const r=await apply(x,c,payload(rr.slice(start,start+5)));assert.equal(r.status,200);assert.equal(r.data.alreadyImported,true);}
 assert.equal(x.db.db.prepare('SELECT count(*) n FROM catalog_batches').get().n,priorBatches);
 assert.equal(x.db.db.prepare('SELECT count(*) n FROM products').get().n,base+71);assert.deepEqual(x.db.db.prepare('PRAGMA foreign_key_check').all(),[]);
 console.log(JSON.stringify({scope:'local-synthetic-only',products:71,groups,baseCatalogRequests:requests,extraResponseLossRetryRequests:1,sqlitePageGrowthBytes:grown,cloudflareCpuMs:null,d1RowsRead:null,d1RowsWritten:null}));x.db.close();
});
