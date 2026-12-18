import {verifiedAirWorkbook} from './verified-air-headers.mjs';
import {largeWorkbook} from './large-excel-fixture.mjs';
import assert from 'node:assert/strict';import fs from 'node:fs/promises';import vm from 'node:vm';import {pathToFileURL} from 'node:url';import path from 'node:path';import {spawn} from 'node:child_process';import {chromium} from '../.browser-tools/node_modules/playwright/index.mjs';
const context={};vm.createContext(context);vm.runInContext(await fs.readFile('public/vendor/xlsx.full.min.js','utf8'),context);const X=context.XLSX;
const server=spawn(process.execPath,['local/server.mjs'],{stdio:'pipe'}),browser=await chromium.launch({headless:true}),ctx=await browser.newContext({viewport:{width:1440,height:1000}}),page=await ctx.newPage(),results=[];
const local='http://127.0.0.1:4182';page.on('dialog',d=>d.accept());
async function run(name,fn){try{await fn();results.push({name,status:'success'});}catch(x){results.push({name,status:'failure',error:x.message,diagnostic:await page.evaluate(()=>({toast:document.querySelector('#toast')?.textContent,productError:document.querySelector('#productError')?.textContent,invalid:[...document.querySelectorAll(':invalid')].map(x=>({name:x.name,message:x.validationMessage}))})).catch(()=>null)});}console.log(JSON.stringify(results.at(-1)));await page.screenshot({path:'test-results/catalog-'+results.length+'.png',fullPage:true});}
const nav=async name=>page.locator('[data-go="'+name+'"]:visible').first().click();
function bytes(ext,id){const w=X.utils.book_new();X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['架空説明'],['商品ID','バリエーションID','商品名','価格','商品コード','税設定','価格設定'],[id,'','架空ブラウザ取込品'+ext,130,'0009','内税','通常']]),'商品');return Buffer.from(X.write(w,{type:'array',bookType:ext==='xls'?'biff8':'xlsx'}));}
try{for(let i=0;i<100;i++){try{if((await fetch(local+'/api/config')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 await page.goto(local);await page.getByRole('button',{name:'経営者・管理者（検証）',exact:true}).click();await page.getByRole('button',{name:/store-a \/ owner/}).click();
 for(const ext of ['xls','xlsx'])await run('実Excel '+ext+' のブラウザ解析・プレビュー・保存',async()=>{
  await nav('products');await page.locator('#catalogImport').click();await page.locator('.catalog-dialog input[type=file]').setInputFiles({name:'synthetic.'+ext,mimeType:'application/octet-stream',buffer:bytes(ext,'browser-'+ext)});
  await page.locator('.catalog-dialog tbody tr').waitFor();await page.locator('.catalog-dialog [data-unit="0"]').selectOption('本');await page.locator('[data-preview]').click();
  await page.locator('[data-save]:not([disabled])').waitFor();await page.locator('[data-save]').click();await page.locator('[data-status]').filter({hasText:'取込完了'}).waitFor();
  const r=await ctx.request.get(local+'/api/stores/store-a/snapshot'),data=await r.json(),p=data.data.products.find(p=>p.name==='架空ブラウザ取込品'+ext);assert.ok(p);assert.equal(p.externalId,'browser-'+ext);await page.locator('.tablewrap').filter({hasText:'Air商品ID: browser-'+ext}).first().waitFor();assert.equal(p.showReport,false);assert.equal(p.managePreparation,false);assert.equal(p.cost,null);
  await page.locator('[data-close]').click();
 });
 await run('複数Excelのドラッグ＆ドロップ・プレビュー・保存',async()=>{
  await nav('products');await page.locator('#catalogImport').click();
  const input=[{name:'synthetic-drop.xls',bytes:[...bytes('xls','drop-xls')]},{name:'synthetic-drop.xlsx',bytes:[...bytes('xlsx','drop-xlsx')]}];
  await page.locator('[data-drop]').evaluate((el,files)=>{const transfer=new DataTransfer();for(const f of files)transfer.items.add(new File([new Uint8Array(f.bytes)],f.name));el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));},input);
  await page.waitForFunction(()=>document.querySelectorAll('.catalog-dialog tbody tr').length===2);
  await page.locator('[data-unit="0"]').selectOption('個');await page.locator('[data-unit="1"]').selectOption('個');await page.locator('[data-preview]').click();await page.locator('[data-save]:not([disabled])').waitFor();await page.locator('[data-save]').click();await page.locator('[data-status]').filter({hasText:'取込完了'}).waitFor();
  await page.locator('[data-close]').click();
 });
 await run('5チェック独立保存と新規日報対象絞り込み',async()=>{
  await nav('products');const p=(await (await ctx.request.get(local+'/api/stores/store-a/snapshot')).json()).data.products.find(p=>p.name==='架空ブラウザ取込品xls');
  await page.locator('[data-product="'+p.id+'"]').click();await page.locator('#productForm [name=showReport]').check();await page.locator('#productForm [name=managePreparation]').check();await page.locator('#productForm [name=manageWaste]').check();await page.locator('#productForm [name=manageInventory]').uncheck();await page.locator('#productForm [name=carry]').check();await page.locator('#productForm button.primary').click();await page.locator('#toast').filter({hasText:'商品を保存しました'}).waitFor();
  const snap=(await (await ctx.request.get(local+'/api/stores/store-a/snapshot')).json()).data.products.find(x=>x.id===p.id);assert.equal(snap.showReport,true);assert.equal(snap.managePreparation,true);assert.equal(snap.manageWaste,true);assert.equal(snap.manageInventory,false);assert.equal(snap.carry,true);assert.equal(snap.cost,null);
  await nav('calendar');
  const existing=(await (await ctx.request.get(local+'/api/stores/store-a/snapshot')).json()).data.reports.map(r=>r.date);
  const candidates=await page.locator('[data-date]').evaluateAll(els=>els.map(e=>e.dataset.date));const unused=candidates.find(d=>!existing.includes(d));assert.ok(unused);
  await page.locator('[data-date="'+unused+'"]').click();assert.equal(await page.locator('input[name$=".prepared"]').count(),4);
 });
 await run('通信しない構造確認ページをfile URLで操作',async()=>{
  const p=await ctx.newPage(),network=[];p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  try{await p.goto(pathToFileURL(path.resolve('excel-checker/index.html')).href);await p.locator('input[type=file]').setInputFiles({name:'synthetic.xls',mimeType:'application/vnd.ms-excel',buffer:bytes('xls','PRIVATE-ID-NOT-FOR-OUTPUT')});await p.locator('pre').filter({hasText:'candidateRows'}).waitFor();const output=await p.locator('pre').textContent();assert.equal(JSON.parse(output).analysis.candidateRows,1);assert.ok(!output.includes('PRIVATE-ID-NOT-FOR-OUTPUT'));assert.ok(!output.includes('架空ブラウザ取込品'));assert.deepEqual(network,[]);}finally{await p.close();}
 });
 await run('32006行40列の架空XLSをブラウザWorkerで直接取込',async()=>{
  await nav('products');await page.locator('#catalogImport').click();
  const buffer=Buffer.from(X.write(largeWorkbook(X),{type:'array',bookType:'biff8',cellStyles:true,sheetStubs:true}));
  await page.locator('.catalog-dialog input[type=file]').setInputFiles({name:'synthetic-large.xls',mimeType:'application/vnd.ms-excel',buffer});
  await page.waitForFunction(()=>document.querySelectorAll('.catalog-dialog tbody tr').length===3);
  for(let i=0;i<3;i++)await page.locator('[data-unit="'+i+'"]').selectOption('本');
  await page.locator('[data-preview]').click();await page.locator('[data-save]:not([disabled])').waitFor();await page.locator('[data-save]').click();await page.locator('[data-status]').filter({hasText:'取込完了'}).waitFor();
  const snap=(await (await ctx.request.get(local+'/api/stores/store-a/snapshot')).json()).data.products;assert.equal(snap.filter(p=>p.externalId?.startsWith('SYNTHETIC-PRIVATE')).length,3);
  assert.ok(!snap.some(p=>p.externalId==='SYNTHETIC-EXAMPLE-NEVER-IMPORT'));await page.locator('[data-close]').click();
 });
 await run('オフライン確認Worker: 大範囲XLSの統計のみ表示・外部通信なし',async()=>{
  const p=await ctx.newPage(),requests=[],buffer=Buffer.from(X.write(largeWorkbook(X),{type:'array',bookType:'biff8',cellStyles:true,sheetStubs:true}));
  p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  try{await p.goto(pathToFileURL(path.resolve('excel-checker/index.html')).href);await p.locator('input[type=file]').setInputFiles({name:'synthetic-large.xls',mimeType:'application/vnd.ms-excel',buffer});
   await p.locator('pre').filter({hasText:'candidateRows'}).waitFor({timeout:50000});
   const output=await p.locator('pre').textContent(),result=JSON.parse(output);
   assert.equal(result.sheetCount,9);assert.equal(result.analysis.actualDataRows,3);assert.equal(result.analysis.candidateRows,3);
   assert.equal(result.analysis.uniqueProductIds,2);assert.equal(result.analysis.variationCount,2);assert.equal(result.analysis.blankRows,31995);assert.equal(result.analysis.reviewCount,0);assert.equal(result.analysis.errorCount,0);
   assert.equal(result.sheets[0].headerDetails[0].row,6);assert.ok(result.sheets[0].headerDetails[0].columns.some(c=>c.label==='商品ID'));
   assert.ok(Number.isFinite(result.elapsedMs)&&result.elapsedMs>0);assert.ok(!output.includes('SYNTHETIC-PRIVATE'));assert.ok(!output.includes('SYNTHETIC-EXAMPLE'));assert.ok(!output.includes('0000012345678'));assert.deepEqual(requests,[]);
  }finally{await p.close();}
 });
 await run('確認ファイル切替時に古い読込を破棄しWorkerの重複を防ぐ',async()=>{
  const p=await ctx.newPage();try{
   await p.goto(pathToFileURL(path.resolve('excel-checker/index.html')).href);
   await p.evaluate(()=>{const original=File.prototype.arrayBuffer;File.prototype.arrayBuffer=async function(){if(this.name==='slow-synthetic.xls')await new Promise(r=>setTimeout(r,200));return original.call(this);};});
   const slow=Buffer.from(X.write(largeWorkbook(X),{type:'array',bookType:'biff8',cellStyles:true,sheetStubs:true}));
   await p.locator('input[type=file]').setInputFiles({name:'slow-synthetic.xls',mimeType:'application/vnd.ms-excel',buffer:slow});
   await p.locator('input[type=file]').setInputFiles({name:'fast-synthetic.xls',mimeType:'application/vnd.ms-excel',buffer:bytes('xls','switch-private-id')});
   await p.locator('pre').filter({hasText:'candidateRows'}).waitFor();
   assert.equal(JSON.parse(await p.locator('pre').textContent()).analysis.candidateRows,1);
   await p.waitForTimeout(500);
   assert.equal(JSON.parse(await p.locator('pre').textContent()).analysis.candidateRows,1);
  }finally{await p.close();}
 });
 await run('見出し診断: 未認識文字列・列記号・不足項目を表示しデータを出さない',async()=>{
  const p=await ctx.newPage(),network=[];p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  try{
   const w=X.utils.book_new();X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([[],[],[],['商品ID','商品名（レシート用）','価格1','価格2'],['SYNTHETIC-PRIVATE-ID','SYNTHETIC-PRIVATE-NAME',120,130]]),'商品情報一括編集');
   const buffer=Buffer.from(X.write(w,{type:'array',bookType:'biff8'}));
   await p.goto(pathToFileURL(path.resolve('excel-checker/index.html')).href);await p.locator('input[type=file]').setInputFiles({name:'synthetic-headers.xls',mimeType:'application/vnd.ms-excel',buffer});
   await p.locator('pre').filter({hasText:'ヘッダー'}).waitFor();await p.locator('#headerConsent').check();await p.locator('#diagnose').click();
   await p.locator('pre').filter({hasText:'header-band-1'}).waitFor();const output=await p.locator('pre').textContent(),r=JSON.parse(output).diagnostic;
   assert.equal(r.columns[2].columnLetter,'C');assert.equal(r.columns[2].cells[0].rawHeader,'価格1');assert.equal(r.columns[2].field,null);assert.ok(r.missingRequired.includes('name'));assert.ok(r.missingRequired.includes('price'));assert.ok(!output.includes('SYNTHETIC-PRIVATE'));assert.deepEqual(network,[]);
   await p.locator('#headerEnd').fill('5');await p.locator('#diagnose').click();await p.locator('pre').filter({hasText:'商品データ行'}).waitFor();assert.ok(!(await p.locator('pre').textContent()).includes('SYNTHETIC-PRIVATE'));
  }finally{await p.close();}
 });
 await run('複数行・結合見出しをブラウザWorkerで解析',async()=>{
  await nav('products');await page.locator('#catalogImport').click();
  const w=X.utils.book_new(),s=X.utils.aoa_to_sheet([['商品ID','商品','販売','税設定','価格設定'],[null,'名','価格',null,null],['synthetic-multiline','架空の複数行検証品',130,'内税','通常']]);
  s['!merges']=[{s:{r:0,c:0},e:{r:1,c:0}},{s:{r:0,c:3},e:{r:1,c:3}},{s:{r:0,c:4},e:{r:1,c:4}}];X.utils.book_append_sheet(w,s,'商品');
  await page.locator('.catalog-dialog input[type=file]').setInputFiles({name:'synthetic-merged.xlsx',mimeType:'application/octet-stream',buffer:Buffer.from(X.write(w,{type:'array',bookType:'xlsx'}))});
  await page.waitForFunction(()=>document.querySelectorAll('.catalog-dialog tbody tr').length===1);
  await page.locator('[data-unit="0"]').selectOption('本');await page.locator('[data-preview]').click();await page.locator('[data-save]:not([disabled])').waitFor();await page.locator('[data-save]').click();await page.locator('[data-status]').filter({hasText:'取込完了'}).waitFor();await page.locator('[data-close]').click();
 });
 await run('40列見出し診断とJSON保存: 空欄・未認識・改行保持と通信なし',async()=>{
  const p=await ctx.newPage(),network=[];p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  try{
   const w=X.utils.book_new(),headers=Array(40).fill(null),body=Array(40).fill(null);headers[2]='商品ID';headers[6]='商品名\n※必須';headers[16]='価格1（未確認）';headers[39]='最終未認識見出し';body[2]='SYNTHETIC-PRIVATE-ID';body[6]='SYNTHETIC-PRIVATE-NAME';body[16]=123456;
   X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([[],[],[],headers,body]),'商品情報一括編集');
   await p.goto(pathToFileURL(path.resolve('excel-checker/index.html')).href);await p.locator('input[type=file]').setInputFiles({name:'synthetic-all40.xls',mimeType:'application/vnd.ms-excel',buffer:Buffer.from(X.write(w,{type:'array',bookType:'biff8'}))});
   await p.locator('pre').filter({hasText:'ヘッダー'}).waitFor();await p.locator('#headerConsent').check();await p.locator('#diagnose').click();await p.locator('pre').filter({hasText:'columnCount'}).waitFor();
   const output=await p.locator('pre').textContent(),r=JSON.parse(output);assert.equal(r.checkerVersion,'1.2-import-5');assert.equal(r.diagnostic.columnCount,40);assert.equal(r.diagnostic.columns[0].columnLetter,'A');assert.equal(r.diagnostic.columns[39].columnLetter,'AN');assert.equal(r.diagnostic.columns[39].status,'unrecognized');assert.ok(!output.includes('SYNTHETIC-PRIVATE'));
   const downloadEvent=p.waitForEvent('download');await p.locator('#saveDiagnostic').click();const download=await downloadEvent;assert.equal(download.suggestedFilename(),'torishu-header-diagnostic.json');const stream=await download.createReadStream();let text='';for await(const chunk of stream)text+=chunk.toString();const saved=JSON.parse(text);assert.equal(saved.diagnostic.columns.length,40);assert.equal(saved.diagnostic.columns[6].cells[0].rawHeader,headers[6]);assert.ok(!text.includes('SYNTHETIC-PRIVATE'));assert.deepEqual(network,[]);
  }finally{await p.close();}
 });
 await run('実見出し形式の通常解析: 必須認識・件数・理由・JSON保存・通信なし',async()=>{
  const p=await ctx.newPage(),network=[];p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  try{
   const w=verifiedAirWorkbook(X,{large:true});await p.goto(pathToFileURL(path.resolve('excel-checker/index.html')).href);
   await p.locator('input[type=file]').setInputFiles({name:'synthetic-verified-large.xls',mimeType:'application/vnd.ms-excel',buffer:Buffer.from(X.write(w,{type:'array',bookType:'biff8',cellStyles:true,sheetStubs:true}))});
   await p.locator('pre').filter({hasText:'importableCount'}).waitFor({timeout:50000});
   const output=await p.locator('pre').textContent(),r=JSON.parse(output);assert.equal(r.checkerVersion,'1.2-import-5');assert.equal(r.analysis.importableCount,3);assert.equal(r.analysis.actualDataRows,3);assert.equal(r.analysis.uniqueProductIds,2);assert.equal(r.analysis.variationCount,2);assert.equal(r.analysis.reviewCount,0);assert.equal(r.analysis.errorCount,0);assert.equal(r.analysis.excludedSheets.length,8);assert.ok(r.analysis.excludedRows>31990);
   assert.deepEqual(r.analysis.requiredRecognition[0].fields.map(f=>f.columns[0]),['C','G','Q']);for(const secret of ['SYNTHETIC-PRIVATE','架空正式名','架空レシート名','0000012345678'])assert.ok(!output.includes(secret));
   const waitDownload=p.waitForEvent('download');await p.locator('#saveDiagnostic').click();const download=await waitDownload;assert.equal(download.suggestedFilename(),'torishu-excel-analysis.json');const stream=await download.createReadStream();let saved='';for await(const chunk of stream)saved+=chunk.toString();assert.equal(JSON.parse(saved).analysis.importableCount,3);assert.ok(!saved.includes('SYNTHETIC-PRIVATE'));assert.deepEqual(network,[]);
  }finally{await p.close();}
 });
 await run('一括登録ダイアログのPC・タブレット・スマートフォン幅',async()=>{
  for(const width of [1440,768,390,320]){await page.setViewportSize({width,height:950});await nav('products');await page.locator('#catalogImport').click();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.locator('[data-close]').click();}
 });
}finally{await fs.writeFile('test-results/catalog-browser.json',JSON.stringify({testedCommit:process.env.GITHUB_SHA,scope:'local fixture authentication only; no staging connection',results},null,2));await browser.close();server.kill();}
if(results.some(r=>r.status==='failure'))process.exitCode=1;
