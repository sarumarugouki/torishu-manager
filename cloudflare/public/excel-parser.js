import {sourceRow,duplicateRows} from './catalog-model.js';
export const LIMITS=Object.freeze({fileBytes:8*1024*1024,sheets:30,headerRows:256,headerSegments:256,candidateRows:5000,materializedCells:600000,estimatedBytes:128*1024*1024,expandedZipBytes:64*1024*1024,zipEntries:2000,timeoutMs:45000});
const aliases={
 '商品ID':'externalId','バリエーションID':'variationId','商品名':'name',
 'バリエーション(種別1)':'variation1','バリエーション(種別2)':'variation2',
 '商品コード':'code','バーコード':'barcode','カテゴリー':'category','カテゴリ':'category',
 '価格':'price','販売価格':'price','価格2':'price2','価格設定':'priceMode','税設定':'tax',
 '適用税率':'taxRate','原価':'cost','削除設定':'deleted','表示/非表示':'visibility','販売単位':'salesUnit'
};
const norm=s=>String(s??'').normalize('NFKC').replace(/[\s\u3000]/g,'').replace(/※.*$/,'').replace(/\*$/,'');
const now=()=>globalThis.performance?.now?.()??Date.now();
const hasData=c=>!!c&&c.t!=='z'&&(!!c.f||!!c.F||(c.v!==undefined&&c.v!==null&&(typeof c.v!=='string'||c.v.trim()!=='')));
const mainSheet=name=>/^商品(?:情報)?一括編集$/.test(norm(name));
const excludedSheet=name=>/記載例|入力例|サンプル|説明|について|設定値|カテゴリ[ー]?一覧|販売単位一覧|分析タグ一覧|基本情報|適用税率/.test(norm(name));
function checkTime(start){if(now()-start>LIMITS.timeoutMs)throw Error('解析が45秒を超えました');}
export function signature(bytes,name){
 const a=new Uint8Array(bytes),xls=/\.xls$/i.test(name),xlsx=/\.xlsx$/i.test(name);
 if(a.length<8||a.length>LIMITS.fileBytes||!xls&&!xlsx)throw Error('8MB以下の.xls/.xlsxを指定してください');
 const ole=[208,207,17,224,161,177,26,225].every((v,i)=>a[i]===v),zip=a[0]===80&&a[1]===75&&a[2]===3&&a[3]===4;
 if(xls&&!ole||xlsx&&!zip)throw Error('拡張子とExcelのファイル形式が一致しません');return xls?'xls':'xlsx';
}
// Bound ZIP expansion before SheetJS allocates XML/worksheet objects. ZIP64/encryption are not supported.
export function checkZip(bytes){
 const a=new Uint8Array(bytes),v=new DataView(a.buffer,a.byteOffset,a.byteLength);let end=-1;
 for(let i=a.length-22;i>=Math.max(0,a.length-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===a.length){end=i;break;}
 if(end<0)throw Error('ZIP構造が不正です');
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),offset=v.getUint32(end+16,true);
 if(v.getUint16(end+4,true)||v.getUint16(end+6,true)||count!==v.getUint16(end+8,true)||count>LIMITS.zipEntries||offset+size>end)throw Error('ZIP構造またはエントリー数が上限外です');
 let p=offset,total=0;
 for(let i=0;i<count;i++){
  if(p+46>offset+size||v.getUint32(p,true)!==0x02014b50)throw Error('ZIP中央ディレクトリが不正です');
  const flags=v.getUint16(p+8,true),compressed=v.getUint32(p+20,true),expanded=v.getUint32(p+24,true),local=v.getUint32(p+42,true);
  if(flags&1||expanded===0xffffffff||compressed===0xffffffff||local===0xffffffff)throw Error('暗号化・ZIP64は対応していません');
  if(local+30>a.length||v.getUint32(local,true)!==0x04034b50)throw Error('ZIPエントリーが不正です');
  const lf=v.getUint16(local+26,true),le=v.getUint16(local+28,true);
  if(local+30+lf+le+compressed>offset)throw Error('ZIP圧縮データが範囲外です');
  total+=expanded;if(total>LIMITS.expandedZipBytes)throw Error('ZIP展開見込が64MBを超えています');
  p+=46+v.getUint16(p+28,true)+v.getUint16(p+30,true)+v.getUint16(p+32,true);if(p>offset+size)throw Error('ZIP中央ディレクトリが不正です');
 }
 if(p!==offset+size)throw Error('ZIP中央ディレクトリが一致しません');return total;
}
function textCell(cell,X){
 if(!cell||!hasData(cell))return {value:null};
 if(cell.f||cell.F)return {value:null,error:'数式セルは取り込みません'};
 if(cell.t==='e')return {value:null,error:'Excelエラーです'};
 if(cell.t==='n'){
  if(!Number.isSafeInteger(cell.v)||cell.v<0)return {value:null,error:'数値セルの精度・形式を確認してください'};
  try{return {value:X.utils.format_cell(cell),numeric:true,format:cell.z};}catch{return {value:null,error:'セル書式を確認してください'};}
 }
 if(cell.t!=='s'&&cell.t!=='str')return {value:null,error:'セル型が未対応です'};
 return {value:cell.v==null?null:String(cell.v)};
}
function scanCells(ws,X,start,budget,onCell){
 let n=0;
 for(const address in ws){
  if(!Object.hasOwn(ws,address)||address[0]==='!')continue;
  if(++n%2048===0)checkTime(start);
  const c=ws[address];
  // SheetJS sheetStubs:false normally omits these entirely; also ignore stubs in direct workbook inputs.
  if(!hasData(c))continue;
  if(!/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(address))continue;
  const pos=X.utils.decode_cell(address);
  if(pos.r>1048575||pos.c>16383)throw Error('Excelセルアドレスが不正です');
  budget.cells++;budget.bytes+=160+address.length*2+(typeof c.v==='string'?c.v.length*2:16)+(typeof c.f==='string'?c.f.length*2:0);
  if(budget.cells>LIMITS.materializedCells||budget.bytes>LIMITS.estimatedBytes)throw Error('実セル数・推定メモリが上限を超えています');
  onCell(c,pos);
 }
}
function inspect(wb,X,start,budget){
 if(!Array.isArray(wb.SheetNames)||wb.SheetNames.length>LIMITS.sheets)throw Error('シート数は30以下にしてください');
 return wb.SheetNames.map(name=>{
  const ws=wb.Sheets[name]||{},byRow=new Map();
  scanCells(ws,X,start,budget,(c,pos)=>{
   if(pos.r>=LIMITS.headerRows||c.f||c.F||typeof c.v!=='string')return;
   const field=aliases[norm(c.v)];if(!field)return;
   if(!byRow.has(pos.r))byRow.set(pos.r,[]);byRow.get(pos.r).push({column:pos.c+1,label:String(c.v).split('※')[0].trim(),field});
  });
  const headerCandidates=[...byRow].sort((a,b)=>a[0]-b[0]).filter(([,cols])=>cols.length>=2).map(([r,columns])=>({row:r+1,columns:columns.sort((a,b)=>a.column-b.column)}));
  const headerDetails=[...byRow].sort((a,b)=>a[0]-b[0]).filter(([,cols])=>['externalId','name','price'].every(k=>cols.some(c=>c.field===k))).map(([r,columns])=>({row:r+1,columns:columns.sort((a,b)=>a.column-b.column),duplicate:new Set(columns.map(c=>c.field)).size!==columns.length}));
  return {name,range:ws['!fullref']||ws['!ref']||null,headers:headerDetails.map(h=>h.row),headerDetails,headerCandidates,role:excludedSheet(name)?'reference':headerDetails.length?'candidate':'reference'};
 });
}
function choose(sheets){
 const mains=sheets.filter(s=>mainSheet(s.name));
 if(mains.length){
  if(!mains.some(s=>s.headerDetails.length))throw Error('商品一括編集の主シートで必要なヘッダーを確認できません');
  for(const s of sheets)s.role=mains.includes(s)&&s.headerDetails.length?'product':'reference';
 }else for(const s of sheets)if(s.role==='candidate')s.role='product';
 return sheets.filter(s=>s.role==='product').map(s=>s.name);
}
function sheetStats(sheet){return {...sheet,rows:0,actualDataRows:0,candidateRows:0,uniqueProductIds:0,variationCount:0,variationRows:0,blankRows:0,nonProductRows:0,readyCount:0,reviewCount:0,errorCount:0};}
function analyze(wb,X,sheets,start,budget,metadataOnly){
 const rows=[],stats=sheets.map(sheetStats);
 for(const s of stats){
  if(s.role!=='product')continue;
  const ws=wb.Sheets[s.name]||{},initial=s.headerDetails[0],columns=new Map(initial.columns.map(c=>[c.field,c.column-1]));
  if(initial.duplicate){rows.push({sheet:s.name,row:initial.row,source:{},status:'error',message:'ヘッダーが重複しています'});continue;}
  const needed=new Set(columns.values()),byRow=new Map();
  // Sparse iteration only. !ref/!fullref area never drives per-cell work.
  scanCells(ws,X,start,budget,(c,pos)=>{
   if(pos.r<initial.row||!needed.has(pos.c))return;
   if(!byRow.has(pos.r))byRow.set(pos.r,new Map());byRow.get(pos.r).set(pos.c,c);
  });
  let map=columns,headerRows=0,lastRow=initial.row-1;const occupied=new Set();
  for(const [ri,cells]of [...byRow].sort((a,b)=>a[0]-b[0])){
   checkTime(start);lastRow=Math.max(lastRow,ri);
   const found={};let duplicate=false;
   for(const [ci,c]of cells){if(c.f||c.F||typeof c.v!=='string')continue;const k=aliases[norm(c.v)];if(k){if(k in found)duplicate=true;found[k]=ci;}}
   if(['externalId','name','price'].every(k=>k in found)){
    headerRows++;if(headerRows>LIMITS.headerSegments)throw Error('繰り返しヘッダーは256区間以下にしてください');occupied.add(ri);if(!s.headers.includes(ri+1)){s.headers.push(ri+1);s.headerDetails.push({row:ri+1,columns:[...cells].filter(([,c])=>typeof c.v==='string'&&aliases[norm(c.v)]).map(([ci,c])=>({column:ci+1,label:String(c.v).split('※')[0].trim(),field:aliases[norm(c.v)]})),duplicate});}
    if(duplicate){rows.push({sheet:s.name,row:ri+1,source:{},status:'error',message:'ヘッダーが重複しています'});map=null;}else map=new Map(Object.entries(found));continue;
   }
   occupied.add(ri);
   if(!map){s.nonProductRows++;continue;}
   const idCell=cells.get(map.get('externalId')),nameCell=cells.get(map.get('name'));
   if(!hasData(idCell)&&!hasData(nameCell)){s.nonProductRows++;continue;}
   s.actualDataRows++;
   const source={},issues=[];
   for(const [key,ci]of map){
    const c=cells.get(ci),v=textCell(c,X);source[key]=v.numeric&&['price','price2','cost'].includes(key)?String(c.v):v.value;
    if(v.error)issues.push(key+':'+v.error);
    if(['externalId','variationId','code','barcode'].includes(key)&&v.numeric&&!/^0+$/.test(v.format||''))issues.push(key+':数値セルのため先頭ゼロ・桁数を確認してください');
   }
   let status=issues.length?'review':'ready',message=issues.join(' / '),clean;
   try{clean=sourceRow(source);}catch(e){clean=source;status='review';message=[message,e.message].filter(Boolean).join(' / ');}
   rows.push({sheet:s.name,row:ri+1,source:clean,status,message});s.rows++;
   if(source.externalId&&source.name)s.candidateRows++;
   if(rows.length>LIMITS.candidateRows)throw Error('実商品データは5000行以下にしてください');
  }
  let declaredLast=lastRow;
  try{if(s.range)declaredLast=Math.max(lastRow,X.utils.decode_range(s.range).e.r);}catch{throw Error('シート範囲の形式が不正です');}
  if(declaredLast>1048575)throw Error('Excelの最大行数を超えています');
  // Blank means no content/formula in the mapped product columns; formatting is ignored.
  s.blankRows=Math.max(0,declaredLast-(initial.row-1)-occupied.size);
 }
 const dedup=duplicateRows(rows);
 const summarize=rr=>({uniqueProductIds:new Set(rr.map(r=>r.source.externalId).filter(Boolean)).size,variationCount:new Set(rr.filter(r=>r.source.externalId&&r.source.variationId).map(r=>JSON.stringify([r.source.externalId,r.source.variationId]))).size,variationRows:rr.filter(r=>r.source.variationId).length,readyCount:rr.filter(r=>r.status==='ready').length,reviewCount:rr.filter(r=>r.status==='review').length,errorCount:rr.filter(r=>r.status==='error').length});
 for(const s of stats)Object.assign(s,summarize(dedup.filter(r=>r.sheet===s.name)));
 const summary={actualDataRows:stats.reduce((n,s)=>n+s.actualDataRows,0),candidateRows:stats.reduce((n,s)=>n+s.candidateRows,0),blankRows:stats.reduce((n,s)=>n+s.blankRows,0),nonProductRows:stats.reduce((n,s)=>n+s.nonProductRows,0),...summarize(dedup),materializedCellsScanned:budget.cells,estimatedCellBytes:budget.bytes};
 const result={sheets:stats,summary,elapsedMs:Math.round((now()-start)*10)/10};
 if(!metadataOnly)result.rows=dedup;
 return result;
}
export function parseWorkbook(wb,X,options={}){
 const start=now(),budget={cells:0,bytes:0},sheets=inspect(wb,X,start,budget);choose(sheets);
 return analyze(wb,X,sheets,start,budget,!!options.metadataOnly);
}
export function readExcel(bytes,name,X,options={}){
 const start=now(),kind=signature(bytes,name);if(kind==='xlsx')checkZip(bytes);
 const base={type:'array',cellFormula:true,cellNF:true,cellHTML:false,cellStyles:false,sheetStubs:false,bookVBA:false,bookDeps:false,dense:false,WTF:false};
 let probe;try{probe=X.read(new Uint8Array(bytes),{...base,sheetRows:LIMITS.headerRows});}catch{throw Error('Excelを読み取れません。破損・暗号化・未対応形式を確認してください');}
 const probeBudget={cells:0,bytes:0},sheets=inspect(probe,X,start,probeBudget);let selected;try{selected=choose(sheets);}catch(e){e.sheets=sheets.map(sheetStats);e.elapsedMs=Math.round(now()-start);throw e;}
 // Only the target sheets are read in full. Do not truncate at 20k rows or derive limits from a styled range.
 probe=null;checkTime(start);
 let full={Sheets:{}};if(selected.length)try{full=X.read(new Uint8Array(bytes),{...base,sheets:selected});}catch{throw Error('商品シートを読み取れません。破損・暗号化を確認してください');}
 const budget={cells:0,bytes:0};try{return analyze(full,X,sheets,start,budget,!!options.metadataOnly);}catch(e){e.sheets=sheets.map(sheetStats);e.elapsedMs=Math.round(now()-start);throw e;}
}
