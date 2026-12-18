import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {readExcel,parseWorkbook,diagnoseHeaderBand,normalizeHeader} from '../public/excel-parser.js';
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync('public/vendor/xlsx.full.min.js','utf8'),ctx);const X=ctx.XLSX;
function wb(rows,merges=[]){const w=X.utils.book_new(),s=X.utils.aoa_to_sheet(rows);s['!merges']=merges;X.utils.book_append_sheet(w,s,'商品情報一括編集');return w;}
const bytes=(w,ext='xls')=>X.write(w,{type:'array',bookType:ext==='xls'?'biff8':'xlsx'});
const item=['SYNTHETIC-PRIVATE-ID','SYNTHETIC-PRIVATE-NAME',120];
test('見出し: 改行・全半角・前後空白・限定した必須注記を正規化',()=>{
 for(const ext of ['xls','xlsx'])for(const name of ['商品\n名','　商品名　','商品名（必須）','商品名[必須]','商品名※必須','商品\u200b名']){
  const result=readExcel(bytes(wb([['商品ＩＤ',name,'販 売 価 格'],item]),ext),'synthetic.'+ext,X);assert.equal(result.rows.length,1);assert.equal(result.rows[0].source.name,item[1]);
 }
 assert.equal(normalizeHeader('　バリエーション（種別１）\r\n'),'バリエーション(種別1)');
});
test('見出し: レシート用名称・価格2・未確認の価格1を商品名/価格へ推測しない',()=>{
 const w=wb([['商品ID','商品名（レシート用）','価格1','価格2'],[...item,130]]);
 assert.throws(()=>readExcel(bytes(w),'synthetic.xls',X),/ヘッダー/);
 const d=diagnoseHeaderBand(bytes(w),'synthetic.xls',X,{sheetName:'商品情報一括編集',startRow:1,endRow:1,confirmHeaderOnly:true});
 assert.ok(d.missingRequired.includes('name'));assert.ok(d.missingRequired.includes('price'));assert.equal(d.columns[2].status,'unrecognized');assert.equal(d.columns[2].cells[0].rawHeader,'価格1');assert.equal(d.columns[3].field,'price2');
});
test('見出し: 縦結合と複数行を見出しとして解決しデータ開始位置を保持',()=>{
 const w=wb([['商品ID','商品','販売'],[null,'名','価格'],item],[{s:{r:0,c:0},e:{r:1,c:0}}]);
 for(const ext of ['xls','xlsx']){const result=readExcel(bytes(w,ext),'synthetic.'+ext,X);assert.equal(result.rows.length,1);assert.equal(result.sheets[0].headerDetails[0].endRow,2);assert.equal(result.rows[0].row,3);assert.equal(result.rows[0].source.externalId,item[0]);}
 const d=diagnoseHeaderBand(bytes(w),'synthetic.xls',X,{sheetName:'商品情報一括編集',startRow:1,endRow:2,confirmHeaderOnly:true});assert.deepEqual(d.missingRequired,[]);assert.equal(d.merges[0].range,'A1:A2');
});
test('見出し: 横結合はアンカー列だけ使用し他列へ自動伝播しない',()=>{
 const w=wb([['商品ID','商品名',null,'価格'],[item[0],item[1],null,120]],[{s:{r:0,c:1},e:{r:0,c:2}}]);
 const r=readExcel(bytes(w),'synthetic.xls',X);assert.equal(r.rows.length,1);
 const d=diagnoseHeaderBand(bytes(w),'synthetic.xls',X,{sheetName:'商品情報一括編集',startRow:1,endRow:1,confirmHeaderOnly:true});assert.equal(d.merges[0].range,'B1:C1');assert.equal(d.columns.find(c=>c.column===3)?.field??null,null);
});
test('見出し: 確認済み範囲で未認識原文・正規化・列記号を出し周辺値は出さない',()=>{
 const w=wb([['商品ID','商品名\n(必須)','販売価格','未確認ヘッダー'],[...item,'SYNTHETIC-PRIVATE-BARCODE']]);
 const d=diagnoseHeaderBand(bytes(w),'synthetic.xls',X,{sheetName:'商品情報一括編集',startRow:1,endRow:1,confirmHeaderOnly:true});
 assert.equal(d.columns[1].columnLetter,'B');assert.equal(d.columns[1].cells[0].rawHeader,'商品名\n(必須)');assert.equal(d.columns[1].cells[0].normalizedHeader,'商品名');assert.equal(d.columns[3].field,null);assert.equal(d.columns[3].cells[0].rawHeader,'未確認ヘッダー');
 assert.ok(d.surrounding.some(r=>r.row===2&&r.scope==='structure-only'));assert.ok(!JSON.stringify(d).includes('SYNTHETIC-PRIVATE'));
});
test('見出し: データ行を含む診断・未同意・広すぎる範囲は拒否',()=>{
 const data=bytes(wb([['商品ID','商品名','価格'],item]));
 for(const options of [{startRow:1,endRow:2,confirmHeaderOnly:true},{startRow:2,endRow:2,confirmHeaderOnly:true},{startRow:1,endRow:1,confirmHeaderOnly:false},{startRow:1,endRow:4,confirmHeaderOnly:true}])assert.throws(()=>diagnoseHeaderBand(data,'synthetic.xls',X,{sheetName:'商品情報一括編集',...options}));
});
test('見出し: vがない旧形式の表示値wを見出しにだけ使用',()=>{
 const w=wb([['商品ID','商品名','価格'],item]);w.Sheets['商品情報一括編集'].B1={t:'s',w:'商品名'};
 const result=parseWorkbook(w,X);assert.equal(result.rows[0].source.name,item[1]);
});
test('見出し: 必須項目不足と重複した商品名を識別し登録しない',()=>{
 const missing=wb([['商品ID','商品名'],[item[0],item[1]]]);assert.throws(()=>parseWorkbook(missing,X),/ヘッダー/);
 const duplicate=wb([['商品ID','商品名','商品名','価格'],[item[0],item[1],'架空別名',120]]);const result=parseWorkbook(duplicate,X);assert.equal(result.rows[0].status,'error');
});

test('見出し診断: A〜ANの全40列を空欄込みで原文保持し認識定義は推測しない',()=>{
 const headers=Array.from({length:40},(_,i)=>'架空の未認識見出し'+(i+1));headers[0]=null;headers[1]=null;headers[2]='商品ID';headers[3]='バリエーションID';headers[6]='商品名\r\n※必須';headers[7]=null;headers[16]='価格1（未確認）';headers[17]='価格2';headers[21]='バーコード';headers[39]='最後の見出し（注記）';
 const body=Array(40).fill(null);body[2]='SYNTHETIC-PRIVATE-ID';body[6]='SYNTHETIC-PRIVATE-NAME';body[16]=123456;body[21]='0000012345678';
 const w=wb([[],[],[],headers,body],[{s:{r:3,c:6},e:{r:3,c:7}}]);
 for(const ext of ['xls','xlsx']){
  const result=diagnoseHeaderBand(bytes(w,ext),'synthetic.'+ext,X,{sheetName:'商品情報一括編集',startRow:4,endRow:4,startColumn:1,endColumn:40,confirmHeaderOnly:true});
  assert.equal(result.columnCount,40);assert.equal(result.columns.length,40);assert.deepEqual(result.columns.map(c=>c.column),Array.from({length:40},(_,i)=>i+1));assert.equal(result.columns[0].columnLetter,'A');assert.equal(result.columns[39].columnLetter,'AN');
  assert.equal(result.columns[0].isBlank,true);assert.equal(result.columns[0].status,'unrecognized');assert.equal(result.columns[0].cells[0].rawHeader,null);
  const decoded=X.read(new Uint8Array(bytes(w,ext)),{type:'array'}).Sheets['商品情報一括編集'].G4.v;
  const g=result.columns[6];assert.equal(g.cells[0].rawHeader,decoded);assert.equal(g.cells[0].rawHeader.replace(/\\r\\n/g,'\\n'),'商品名\\n※必須');assert.equal(g.cells[0].containsLineBreak,true);assert.equal(g.cells[0].hasRequiredMark,true);assert.equal(g.cells[0].escapedHeader,JSON.stringify(decoded));assert.equal(g.field,'name');assert.equal(g.mergedCells[0].range,'G4:H4');
  assert.equal(result.columns[16].cells[0].rawHeader,'価格1（未確認）');assert.equal(result.columns[16].cells[0].normalizedHeader,'価格1(未確認)');assert.equal(result.columns[16].field,null);assert.ok(result.missingRequired.includes('price'));
  assert.equal(result.columns[39].cells[0].rawHeader,'最後の見出し（注記）');assert.equal(result.columns[39].cells[0].hasRequiredMark,false);
  const output=JSON.stringify(result);for(const secret of ['SYNTHETIC-PRIVATE','123456','0000012345678'])assert.ok(!output.includes(secret));
  assert.ok(result.surrounding.some(r=>r.row===5&&r.scope==='structure-only'));
 }
 assert.throws(()=>diagnoseHeaderBand(bytes(w),'synthetic.xls',X,{sheetName:'商品情報一括編集',startRow:4,endRow:4,startColumn:0,endColumn:40,confirmHeaderOnly:true}),/診断列/);
});
