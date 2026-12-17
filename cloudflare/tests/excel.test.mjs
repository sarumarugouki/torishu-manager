import {largeWorkbook} from './large-excel-fixture.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {readExcel,signature,parseWorkbook,checkZip,LIMITS} from '../public/excel-parser.js';
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync('public/vendor/xlsx.full.min.js','utf8'),ctx);const X=ctx.XLSX;assert.equal(X.version,'0.20.3');
export function workbook(){const w=X.utils.book_new();X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['架空の説明'],[],['商品ID','バリエーションID','商品名 ※必須','価格','商品コード','バーコード'],['0001','','架空品A',120,'00003','0000012345678'],[],['0002','v1','架空品B',130,'','']]),'架空商品');X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['説明だけ']]),'説明');return w;}
test('Excel: 真のXLS/XLSXを直接読込、複数シート・ヘッダー位置・空行・先頭ゼロ',()=>{for(const ext of ['xls','xlsx']){const bytes=X.write(workbook(),{type:'array',bookType:ext==='xls'?'biff8':'xlsx'}),r=readExcel(bytes,'synthetic.'+ext,X);assert.equal(r.sheets.length,2);assert.equal(r.sheets[0].headers[0],3);assert.equal(r.rows.length,2);assert.equal(r.rows[0].source.code,'00003');assert.equal(r.rows[0].source.barcode,'0000012345678');assert.equal(r.rows[1].source.variationId,'v1');}});
test('Excel: 形式偽装・ZIPでないファイル・拡張子不正を拒否',()=>{assert.throws(()=>signature(new Uint8Array(10).buffer,'a.xlsx'));assert.throws(()=>signature(X.write(workbook(),{type:'array',bookType:'xlsx'}),'a.xls'));assert.throws(()=>signature(new Uint8Array(10).buffer,'a.csv'));});
test('Excel: 数式・外部リンク・ID精度を推測しない',()=>{const w=workbook(),s=w.Sheets['架空商品'];s.A4={t:'n',v:1,z:'General'};s.B4={t:'s',f:'HYPERLINK("https://example.invalid")',v:'cached'};s.C4.l={Target:'https://example.invalid'};const r=parseWorkbook(w,X);assert.equal(r.rows[0].status,'review');assert.match(r.rows[0].message,/数式/);assert.equal(r.rows[0].source.variationId,'');});
test('Excel: 数値セルの明示ゼロ書式を保持・重複キーはエラー',()=>{const w=workbook(),s=w.Sheets['架空商品'];s.E4={t:'n',v:3,z:'00000'};s.A6={t:'s',v:'0001'};s.B6={t:'s',v:''};const r=parseWorkbook(w,X);assert.equal(r.rows[0].source.code,'00003');assert.equal(r.rows[1].status,'error');});
test('Excel: 宣言範囲と実データを区別・商品ID未設定は保留',()=>{const w=workbook();w.Sheets['架空商品'].A4={t:'s',v:''};assert.equal(parseWorkbook(w,X).rows[0].status,'review');w.Sheets['架空商品']['!ref']='A1:XFD1048576';assert.equal(parseWorkbook(w,X).rows.length,2);});

test('Excel: 列順の異なる複数商品シートと繰り返しヘッダー',()=>{const w=workbook();X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['商品名','価格','商品ID','バリエーションID'],['架空別シート',150,'0003',''],['商品名','価格','商品ID','バリエーションID'],['架空別シート2',160,'0004','']]),'追加商品');for(const ext of ['xls','xlsx']){const r=readExcel(X.write(w,{type:'array',bookType:ext==='xls'?'biff8':'xlsx'}),'synthetic.'+ext,X);assert.equal(r.rows.length,4);assert.equal(r.sheets[2].headers.length,2);assert.equal(r.rows[3].source.externalId,'0004');}});

test('Excel: 32006行40列・大量書式・9シートのXLSを加工せず疎解析',()=>{
 const wb=largeWorkbook(X),bytes=X.write(wb,{type:'array',bookType:'biff8',cellStyles:true,sheetStubs:true});
 assert.ok(bytes.byteLength<=LIMITS.fileBytes,'synthetic XLS must fit the same file limit');
 const result=readExcel(bytes,'synthetic-large.xls',X);
 assert.equal(result.sheets.length,9);assert.equal(result.sheets[0].range,'A1:AN32006');
 assert.equal(result.summary.actualDataRows,3);assert.equal(result.summary.candidateRows,3);assert.equal(result.summary.uniqueProductIds,2);assert.equal(result.summary.variationCount,2);
 assert.equal(result.summary.nonProductRows,1);assert.equal(result.summary.blankRows,31995);
 assert.equal(result.summary.reviewCount,0);assert.equal(result.summary.errorCount,0);
 assert.ok(result.rows.some(r=>r.source.externalId==='SYNTHETIC-PRIVATE-LAST'),'must not truncate data after 20k');
 assert.ok(!result.rows.some(r=>r.source.externalId==='SYNTHETIC-EXAMPLE-NEVER-IMPORT'));
 assert.equal(result.sheets.find(s=>s.name==='記載例').role,'reference');
 assert.equal(result.sheets[0].headerDetails[0].row,6);assert.ok(result.sheets[0].headers.includes(11));
 assert.ok(result.summary.materializedCellsScanned<1000,'formatting is not data');assert.ok(result.elapsedMs<LIMITS.timeoutMs);
 fs.mkdirSync('.local',{recursive:true});fs.writeFileSync('.local/synthetic-large.xls',Buffer.from(bytes));
 const metadata=readExcel(bytes,'synthetic-large.xls',X,{metadataOnly:true}),serialized=JSON.stringify(metadata);
 assert.ok(!('rows'in metadata));for(const secret of ['SYNTHETIC-PRIVATE','SYNTHETIC-EXAMPLE','0000012345678'])assert.ok(!serialized.includes(secret));
 console.log(JSON.stringify({syntheticLargeXlsBytes:bytes.byteLength,elapsedMs:result.elapsedMs,materializedCellsScanned:result.summary.materializedCellsScanned}));
});
test('Excel: 記載例だけを商品化しない・主シートのヘッダーを必須確認',()=>{
 const w=X.utils.book_new();X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['商品ID','商品名','価格'],['fake','架空',1]]),'記載例');assert.equal(parseWorkbook(w,X).rows.length,0);
 X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['主シートだがヘッダーがない']]),'商品情報一括編集');assert.throws(()=>parseWorkbook(w,X),/ヘッダー/);
 w.Sheets['商品情報一括編集']=X.utils.aoa_to_sheet([['商品ID','商品名','未対応列'],['SYNTHETIC-PRIVATE-ID','SYNTHETIC-PRIVATE-NAME',1]]);
 try{readExcel(X.write(w,{type:'array',bookType:'biff8'}),'synthetic.xls',X,{metadataOnly:true});assert.fail('must reject missing price header');}catch(e){assert.match(e.message,/ヘッダー/);assert.equal(e.sheets.length,2);assert.equal(e.sheets[1].headerCandidates[0].row,1);assert.ok(!JSON.stringify(e.sheets).includes('SYNTHETIC-PRIVATE'));}
});
test('Excel: 実商品データ件数・推定メモリ・ZIP展開上限は維持',()=>{
 const w=workbook(),s=w.Sheets['架空商品'];s.A4={t:'s',v:'x'.repeat(70*1024*1024)};assert.throws(()=>parseWorkbook(w,X),/推定メモリ/);
 const data=new Uint8Array(X.write(workbook(),{type:'array',bookType:'xlsx'})),view=new DataView(data.buffer);
 const end=data.length-22,central=view.getUint32(end+16,true);view.setUint32(central+24,LIMITS.expandedZipBytes+1,true);assert.throws(()=>checkZip(data),/64MB/);
 const many=X.utils.book_new(),sheet=X.utils.aoa_to_sheet([['商品ID','商品名','価格'],...Array.from({length:5001},(_,i)=>['synthetic-'+i,'架空',1])]);X.utils.book_append_sheet(many,sheet,'商品');assert.throws(()=>parseWorkbook(many,X),/5000/);
});
