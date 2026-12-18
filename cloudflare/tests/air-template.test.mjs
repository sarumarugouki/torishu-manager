import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {AIR_HEADERS,EXPECTED_FIELDS,verifiedAirWorkbook} from './verified-air-headers.mjs';
import {readExcel,normalizeHeader,diagnoseHeaderBand} from '../public/excel-parser.js';
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync('public/vendor/xlsx.full.min.js','utf8'),ctx);const X=ctx.XLSX;
const encoded=(wb,ext='xls')=>X.write(wb,{type:'array',bookType:ext==='xls'?'biff8':'xlsx',cellStyles:true,sheetStubs:true});
test('実見出し形式: 全29見出しの完全一致・11空欄・原文の保持',()=>{
 const w=verifiedAirWorkbook(X),d=diagnoseHeaderBand(encoded(w),'synthetic.xls',X,{sheetName:'商品情報一括編集',startRow:4,endRow:4,confirmHeaderOnly:true});
 assert.equal(d.columns.length,40);assert.deepEqual(d.columns.slice(0,29).map(c=>c.field),EXPECTED_FIELDS);assert.ok(d.columns.slice(29).every(c=>c.isBlank));
 assert.equal(d.columns[6].cells[0].rawHeader,AIR_HEADERS[6]);assert.equal(d.columns[16].cells[0].rawHeader,AIR_HEADERS[16]);assert.deepEqual(d.missingRequired,[]);
 assert.equal(d.columns[7].field,'receiptName');assert.equal(d.columns[8].field,'inputName');assert.equal(d.columns[17].field,'price2');assert.equal(d.columns[27].field,'oldCode');assert.equal(d.columns[27].usage,'reference-only');
});
test('実見出し形式: XLS/XLSX共通で正式名・基本価格・コードを区別',()=>{
 for(const ext of ['xls','xlsx']){
  const result=readExcel(encoded(verifiedAirWorkbook(X),ext),'synthetic.'+ext,X);
  assert.equal(result.rows.length,3);assert.equal(result.summary.importableCount,3);assert.equal(result.summary.uniqueProductIds,2);assert.equal(result.summary.variationCount,2);assert.equal(result.summary.reviewCount,0);assert.equal(result.summary.errorCount,0);
  const p=result.rows[0].source;assert.equal(p.name,'架空正式名0');assert.equal(p.price,'120');assert.equal(p.code,'000007');assert.equal(p.barcode,'0000012345678');assert.equal(p.cost,'99');assert.equal(p.visibility,'非表示');assert.equal(p.receiptName,undefined);assert.equal(p.oldCode,undefined);assert.equal(result.rows[2].source.code,null);assert.equal(result.rows[2].source.cost,null);
  const fields=result.summary.requiredRecognition[0].fields;assert.deepEqual(fields.map(f=>f.columns[0]),['C','G','Q']);
 }
});
test('実見出し形式: 列順を変えても列位置に依存せず照合',()=>{
 const r=readExcel(encoded(verifiedAirWorkbook(X,{rotate:7})),'synthetic.xls',X);assert.equal(r.rows[0].source.name,'架空正式名0');assert.equal(r.rows[0].source.price,'120');assert.equal(r.rows[0].source.code,'000007');assert.ok(r.summary.requiredRecognition[0].fields.find(f=>f.field==='name').columns[0]!=='G');
});
test('実見出し形式: 必須項目を副名称・価格2・旧コードで代用しない',()=>{
 for(const address of ['G4','Q4']){const w=verifiedAirWorkbook(X);delete w.Sheets['商品情報一括編集'][address];assert.throws(()=>readExcel(encoded(w),'synthetic.xls',X),/ヘッダー/);}
 const w=verifiedAirWorkbook(X);delete w.Sheets['商品情報一括編集'].T4;const r=readExcel(encoded(w),'synthetic.xls',X);assert.equal(r.rows[0].source.code,null);
 assert.equal(normalizeHeader('【必須】商品名\n※49文字'),'商品名');assert.equal(normalizeHeader('【必須】価格 ※半角数字'),'価格');assert.equal(normalizeHeader('商品名（レシート用）\n※説明'),'商品名(レシート用)');assert.equal(normalizeHeader('旧商品コード\n※説明'),'旧商品コード');
});
test('実見出し形式: 削除・価格2等を要確認とし理由だけ集計',()=>{
 const w=verifiedAirWorkbook(X),s=w.Sheets['商品情報一括編集'];s.E5={t:'s',v:'削除'};s.R6={t:'n',v:170};const r=readExcel(encoded(w),'synthetic.xls',X,{metadataOnly:true});
 assert.equal(r.summary.importableCount,1);assert.equal(r.summary.reviewCount,2);assert.equal(r.summary.withheldRows,2);assert.equal(r.summary.withheldReasons.reduce((n,x)=>n+x.count,0),2);assert.ok(!JSON.stringify(r).includes('SYNTHETIC-PRIVATE'));assert.ok(!JSON.stringify(r).includes('架空正式名'));
});
test('実見出し形式: 32006行のNo/チェック欄/書式・参照シートを商品化しない',()=>{
 const data=encoded(verifiedAirWorkbook(X,{large:true}));assert.ok(data.byteLength<=8*1024*1024);const r=readExcel(data,'synthetic-large.xls',X,{metadataOnly:true});
 assert.equal(r.summary.actualDataRows,3);assert.equal(r.summary.importableCount,3);assert.equal(r.summary.uniqueProductIds,2);assert.equal(r.summary.variationCount,2);assert.equal(r.summary.excludedSheets.length,8);assert.ok(r.summary.excludedRows>31990);assert.equal(r.summary.excludedRows,r.summary.excludedRowReasons.reduce((n,x)=>n+x.count,0));assert.ok(!('rows'in r));assert.ok(!JSON.stringify(r).includes('SYNTHETIC-PRIVATE'));assert.ok(!JSON.stringify(r).includes('架空正式名'));
 console.log(JSON.stringify({verifiedFormatSyntheticBytes:data.byteLength,actualRows:r.summary.actualDataRows,importable:r.summary.importableCount,elapsedMs:r.elapsedMs}));
});
