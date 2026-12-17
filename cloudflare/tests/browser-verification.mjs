import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from '../.browser-tools/node_modules/playwright/index.mjs';

const live='https://torishu-manager-staging.sarumaru-gouki.workers.dev';
const local='http://127.0.0.1:4182';
await fs.mkdir('test-results',{recursive:true});
const results=[],errors=[];
const server=spawn(process.execPath,['local/server.mjs'],{stdio:['ignore','pipe','pipe']});
let output='';server.stdout.on('data',d=>output+=d);server.stderr.on('data',d=>output+=d);
const browser=await chromium.launch({headless:true});
const ctx=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo',acceptDownloads:true});
let page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
async function run(name,target,fn){
 try{await fn();results.push({name,target,status:process.env.SKIP_LIVE_STAGING&&target.startsWith('Cloudflare')?'skipped':'success'});}
 catch(e){results.push({name,target,status:'failure',error:e.message});}
 await page.screenshot({path:'test-results/'+String(results.length).padStart(2,'0')+'.png',fullPage:true}).catch(()=>{});
 console.log(JSON.stringify(results.at(-1)));
}
async function text(selector,expected){await page.locator(selector).filter({hasText:expected}).first().waitFor();}
async function nav(name){await page.locator('[data-go="'+name+'"]:visible').first().click();}
async function login(p,role='owner'){
 await p.goto(local);
 await p.getByRole('button',{name:({owner:'経営者・管理者',manager:'店長',staff:'一般スタッフ',device:'現場専用端末'}[role])+'（検証）',exact:true}).click();
 await p.getByRole('button',{name:new RegExp('store-a / '+role)}).click();
 await p.locator('#cloudbar').filter({hasText:role}).waitFor();
}
async function snapshot(){const r=await ctx.request.get(local+'/api/stores/store-a/snapshot');assert.equal(r.status(),200);return r.json();}
try{
 for(let n=0;n<100;n++){try{if((await fetch(local+'/api/config')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 await run('検証環境: Firebaseログイン画面・配信ファイル一致','Cloudflare staging / unauthenticated',async()=>{
  if(process.env.SKIP_LIVE_STAGING)return;
  for(let attempt=0;attempt<30;attempt++){
   if(await (await ctx.request.get(live+'/app.js')).text()===await fs.readFile('public/app.js','utf8'))break;
   await new Promise(r=>setTimeout(r,2000));
  }
  const html=await (await ctx.request.get(live+'/')).text();
  assert.equal(html,await fs.readFile('public/index.html','utf8'));
  for(const file of ['app.js','entry.js'])assert.equal(await (await ctx.request.get(live+'/'+file)).text(),await fs.readFile('public/'+file,'utf8'),file+' does not match tested source');
  const config=await (await ctx.request.get(live+'/api/config')).json();
  assert.equal(config.mode,'production');assert.equal(config.provider,'firebase');assert.equal(config.firebaseProjectId,'torishu-manager');
  await page.goto(live);await page.locator('input[name=email]').waitFor();
  assert.equal(await page.locator('input[name=password]').count(),1);
  assert.equal(await page.getByRole('button',{name:/（検証）/}).count(),0);
 });
 await run('検証環境: 未認証APIとローカル検証認証の拒否','Cloudflare staging / unauthenticated',async()=>{
  if(process.env.SKIP_LIVE_STAGING)return;
  for(const path of ['/api/me','/api/stores','/api/stores/staging-a/snapshot','/api/stores/staging-a/labor?date=2026-12-17','/api/stores/staging-a/products']){
   const r=await ctx.request.get(live+path);assert.equal(r.status(),401,path);assert.deepEqual(Object.keys(await r.json()),['error']);
  }
  const r=await ctx.request.post(live+'/api/session',{headers:{Origin:live,'X-Local-Identity':'owner'},data:{}});
  assert.equal(r.status(),401);
 });
 await run('検証環境: ログイン画面のPC・タブレット・スマートフォン幅','Cloudflare staging / unauthenticated',async()=>{
  if(process.env.SKIP_LIVE_STAGING)return;
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow at '+width);
   await page.locator('input[name=email]').fill('browser-layout@example.com');
   await page.screenshot({path:'test-results/staging-login-'+width+'.png',fullPage:true});
  }
  await page.setViewportSize({width:1440,height:1000});
 });
 await run('商品追加ダイアログと保存成功通知','local SQLite compatibility / fixture auth',async()=>{
  await login(page);await nav('products');await page.locator('#addProduct').click();
  await page.locator('#modal[open] #productForm').waitFor();
  await page.locator('#productForm [name=code]').fill('UI-TEST-001');
  await page.locator('#productForm [name=name]').fill('架空のブラウザ検証商品');
  await page.locator('#productForm [name=price]').fill('120');
  await page.locator('#productForm [name=cost]').fill('40');
  await page.locator('#productForm [name=sample]').uncheck();
  await page.locator('#productForm button.primary').click();
  await text('#toast','商品を保存しました');
  assert.equal((await snapshot()).data.products.filter(p=>p.code==='UI-TEST-001').length,1);
 });
 await run('通信失敗通知・入力保持・再送時の二重保存防止','local SQLite compatibility / fixture auth',async()=>{
  await page.locator('#addProduct').click();
  await page.locator('#productForm [name=code]').fill('UI-OFFLINE-001');
  await page.locator('#productForm [name=name]').fill('架空の通信切断検証商品');
  await page.locator('#productForm [name=sample]').uncheck();
  await ctx.setOffline(true);await page.locator('#productForm button.primary').click();
  await text('#toast','保存できません');
  assert.equal(await page.locator('#productForm [name=name]').inputValue(),'架空の通信切断検証商品');
  await ctx.setOffline(false);await page.locator('#productForm button.primary').click();
  await text('#toast','商品を保存しました');
  assert.equal((await snapshot()).data.products.filter(p=>p.code==='UI-OFFLINE-001').length,1);
 });
 let date;
 await run('日報の下書き登録・編集・提出・自動計算','local SQLite compatibility / fixture auth',async()=>{
  await nav('report');date=await page.locator('[name=date]').inputValue();
  await page.locator('[name=reporter]').fill('架空の検証報告者');
  await page.locator('[name=cash]').fill('150000');await page.locator('[name=customers]').fill('100');
  await page.locator('[name="item.0.prepared"]').fill('10');await page.locator('[name="item.0.sold"]').fill('10');
  await page.locator('#saveDraft').click();await text('#toast','下書きを保存しました');
  let snap=await snapshot(),r=snap.data.reports.find(r=>r.date===date);assert.equal(r.status,'draft');assert.equal(r.cash,150000);
  await page.locator('[data-edit="'+r.id+'"]').click();await page.locator('[name=cash]').fill('160000');
  await text('#liveTotals','¥1,600');await text('#liveTotals','106.7%');
  await page.locator('#reportForm button[type=submit]').click();
  await page.getByRole('button',{name:'確認して実行',exact:true}).click();
  await text('#toast','日報を提出しました');
  snap=await snapshot();r=snap.data.reports.find(r=>r.date===date);assert.equal(r.status,'submitted');assert.equal(r.cash,160000);
  assert.equal(snap.data.reports.filter(r=>r.date===date).length,1);
 });
 await run('ダッシュボード反映・別ブラウザコンテキスト共有','local SQLite compatibility / fixture auth',async()=>{
  await nav('dashboard');await text('.cards','¥160,000');
  const second=await browser.newContext({timezoneId:'Asia/Tokyo'}),p=await second.newPage();
  try{await login(p);await p.locator('.cards').filter({hasText:'¥160,000'}).waitFor();}finally{await second.close();}
 });
 await run('未保存入力の暗号化退避・再読み込み後の復元','local SQLite compatibility / fixture auth',async()=>{
  await nav('report');await page.evaluate(()=>{window.torishuRecoveryReady=false;});
  await page.locator('[name=notes]').fill('架空の未保存入力・復旧テスト');
  await page.waitForFunction(()=>window.torishuRecoveryReady===true);
  await ctx.setOffline(true);
  assert.equal(await page.locator('[name=notes]').inputValue(),'架空の未保存入力・復旧テスト');
  await ctx.setOffline(false);await page.reload();
  await page.getByRole('button',{name:/store-a \/ owner/}).click();
  await page.getByRole('button',{name:'確認して実行',exact:true}).click();
  assert.equal(await page.locator('[name=notes]').inputValue(),'架空の未保存入力・復旧テスト');
  assert.equal(await page.locator('#productForm:visible').count(),0,'closed product editor must not reappear during report recovery');
  await page.locator('#saveDraft').click();await text('#toast','下書きを保存しました');
 });
 await run('ログアウト・再ログイン後の保存済みデータ保持','local SQLite compatibility / fixture auth',async()=>{
  await page.locator('#logout').click();
  await page.getByRole('button',{name:'経営者・管理者（検証）',exact:true}).waitFor();
  await login(page);const snap=await snapshot();
  assert.equal(snap.data.products.filter(p=>p.code==='UI-TEST-001').length,1);
  assert.equal(snap.data.reports.find(r=>r.date===date).notes,'架空の未保存入力・復旧テスト');
 });
 await run('4権限・店舗分離・財務取得拒否','local SQLite compatibility / fixture auth',async()=>{
  for(const role of ['owner','manager','staff','device']){
   const c=await browser.newContext(),p=await c.newPage();
   try{
    await login(p,role);
    const r=await c.request.get(local+'/api/stores/store-a/labor?date='+date);assert.equal(r.status(),role==='owner'?200:403);
    const cross=await c.request.get(local+'/api/stores/store-b/snapshot');assert.equal(cross.status(),403);
    const admin=await c.request.get(local+'/api/stores/store-a/members');assert.equal(admin.status(),role==='owner'?200:403);
    if(['staff','device'].includes(role)){
     assert.equal(await p.locator('[data-go=dashboard]').count(),0);
     assert.equal((await c.request.get(local+'/api/stores/store-a/snapshot')).status(),403);
     assert.equal((await c.request.get(local+'/api/stores/store-a/costs')).status(),403);
    }
   }finally{await c.close();}
  }
 });
 await run('管理画面・日報入力・商品ダイアログの端末幅','local SQLite compatibility / fixture auth',async()=>{
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:950});
   for(const name of ['dashboard','report','products']){
    await nav(name);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' horizontal overflow at '+width);
   }
   await page.locator('#addProduct').click();await page.locator('#modal[open]').waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'product modal horizontal overflow at '+width);
   await page.screenshot({path:'test-results/local-product-'+width+'.png',fullPage:true});
   await page.locator('#cancelProduct').click();
  }
 });
 await run('共有ダイアログ・保存通知のJavaScript例外なし','local SQLite compatibility / fixture auth',async()=>{
  assert.deepEqual(errors,[]);
 });
}finally{
 await ctx.setOffline(false).catch(()=>{});
 await fs.writeFile('test-results/browser-results.json',JSON.stringify({baseCommit:'d8bb6d41996297495d081e8d39270fcff7ccd7d0',testedCommit:process.env.GITHUB_SHA||null,note:'No Firebase passwords or staff data used. Local fixture results do not prove live Firebase/D1 writes.',results},null,2));
 await browser.close();server.kill();
}
if(results.some(r=>r.status==='failure'))process.exitCode=1;
