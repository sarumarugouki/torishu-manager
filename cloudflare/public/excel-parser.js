import {sourceRow,duplicateRows,confirmedPrice,SOURCE_FIELDS} from './catalog-model.js';
export const LIMITS=Object.freeze({fileBytes:8*1024*1024,sheets:30,headerRows:256,headerSegments:256,candidateRows:5000,materializedCells:600000,estimatedBytes:128*1024*1024,expandedZipBytes:64*1024*1024,zipEntries:2000,timeoutMs:45000});
const aliases={
 'No.':'rowNumber','チェック結果':'checkResult','商品名(レシート用)':'receiptName','商品名(商品入力用)':'inputName','税率別価格':'taxPriceMode','自動発番(バーコード)':'barcodeAutoNumber','ポイント付与対象':'pointsEligible','レシート印字設定':'receiptPrint','登録番号印字設定':'registrationNumberPrint','備考':'notes','旧商品コード':'oldCode','分析タグ':'analysisTag',
 '商品ID':'externalId','バリエーションID':'variationId','商品名':'name',
 'バリエーション(種別1)':'variation1','バリエーション(種別2)':'variation2',
 '商品コード':'code','バーコード':'barcode','カテゴリー':'category','カテゴリ':'category',
 '価格':'price','販売価格':'price','価格2':'price2','価格設定':'priceMode','税設定':'tax',
 '適用税率':'taxRate','原価':'cost','削除設定':'deleted','表示/非表示':'visibility','販売単位':'salesUnit'
};
// Verified Air header grammar; compare the remaining complete field name, never a substring.
export const normalizeHeader=s=>String(s??'').normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFEFF]/g,'').split('※')[0].replace(/[\s\u3000]/g,'').replace(/^(?:【必須】|\[必須\]|\(必須\)|\*)+/,'').replace(/(?:\(必須\)|\[必須\]|【必須】|必須|\*)+$/,'');
const referenceFields=new Set(['rowNumber','checkResult','receiptName','inputName','barcodeAutoNumber','pointsEligible','receiptPrint','registrationNumberPrint','notes','oldCode','analysisTag']);
const importField=field=>SOURCE_FIELDS.includes(field);
const norm=normalizeHeader;
const required=['externalId','name','price'];
const fragments=new Set(['商品','名','販売','価格','1','2','※必須','必須','(必須)','[必須]']);
function headerText(c){
 if(!c||c.f||c.F||c.t==='e')return null;
 if(typeof c.v==='string')return {text:c.v,source:'v'};
 if(c.v===undefined&&typeof c.w==='string')return {text:c.w,source:'w'};
 return null;
}
function headerMerges(ws){return (ws['!merges']||[]).filter(m=>[m.s.r,m.e.r,m.s.c,m.e.c].every(Number.isInteger)&&m.s.r>=0&&m.s.c>=0&&m.e.r>=m.s.r&&m.e.c>=m.s.c&&m.s.r<LIMITS.headerRows&&m.e.r<LIMITS.headerRows&&m.e.c<256).slice(0,1024);}
function anchorCell(ws,r,c,merges,X){
 const m=merges.find(m=>m.s.r<=r&&m.e.r>=r&&m.s.c===c&&m.e.c===c);
 return {cell:ws[X.utils.encode_cell({r:m?m.s.r:r,c})],row:m?m.s.r:r,column:c,merge:m};
}
function bandColumns(ws,start,end,cols,merges,X,raw=false){
 return cols.map(c=>{
  const parts=[],cells=[];const seen=new Set();
  for(let r=start;r<=end;r++){
   const a=anchorCell(ws,r,c,merges,X),address=X.utils.encode_cell({r:a.row,c:a.column});
   if(seen.has(address))continue;seen.add(address);if(raw&&(a.row<start||a.row>end)){cells.push({row:r+1,address,rawHeader:null,normalizedHeader:null,anchorOutsideBand:true});continue;}
   const t=headerText(a.cell);if(raw&&t&&t.text.length>500)throw Error('見出し文字数が上限を超えています');
   cells.push({row:r+1,address,source:t?.source??null,...(raw?{rawHeader:t?.text??null,normalizedHeader:t?norm(t.text):null}:{}),hasFormula:!!(a.cell?.f||a.cell?.F)});
   if(t?.text.trim())parts.push(t.text);
  }
  const unique=[...new Set(parts.map(norm).filter(Boolean))],joined=unique.join('');
  const direct=aliases[joined],last=aliases[unique.at(-1)],known=[...new Set(unique.map(t=>aliases[t]).filter(Boolean))];
  const priceGroup=unique.length>1&&unique[0]==='価格'&&['1','2'].includes(unique.at(-1));
  const ambiguous=known.length>1;
  const field=ambiguous?null:priceGroup?direct:direct||(unique.length===1?last:null);
  return {column:c+1,columnLetter:X.utils.encode_col(c),label:parts.join(' / '),normalizedHeader:joined,field:field??null,status:field?'recognized':ambiguous?'ambiguous':'unrecognized',usage:field?(referenceFields.has(field)?'reference-only':'import'):null,cells};
 });
}
function canContinueHeader(ws,r,cols,merges,X){
 let count=0;
 for(const c of cols){
  const cell=ws[X.utils.encode_cell({r,c})];if(!hasData(cell))continue;
  const t=headerText(cell);if(!t||t.text.length>160)return false;
  const n=norm(t.text);if(!aliases[n]&&!fragments.has(n)&&n!=='')return false;count++;
 }
 return count>0;
}

const now=()=>globalThis.performance?.now?.()??Date.now();
const hasData=c=>!!c&&c.t!=='z'&&(!!c.f||!!c.F||((c.v!==undefined&&c.v!==null&&(typeof c.v!=='string'||c.v.trim()!==''))||(c.v===undefined&&typeof c.w==='string'&&c.w.trim()!=='')));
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
  budget.cells++;budget.bytes+=160+address.length*2+(typeof c.v==='string'?c.v.length*2:16)+(typeof c.f==='string'?c.f.length*2:0)+(typeof c.w==='string'?c.w.length*2:0);
  if(budget.cells>LIMITS.materializedCells||budget.bytes>LIMITS.estimatedBytes)throw Error('実セル数・推定メモリが上限を超えています');
  onCell(c,pos);
 }
}
function inspect(wb,X,start,budget){
 if(!Array.isArray(wb.SheetNames)||wb.SheetNames.length>LIMITS.sheets)throw Error('シート数は30以下にしてください');
 return wb.SheetNames.map(name=>{
  const ws=wb.Sheets[name]||{},rowCells=new Map(),cols=new Set(),merges=headerMerges(ws);
  scanCells(ws,X,start,budget,(c,pos)=>{if(pos.r>=LIMITS.headerRows||pos.c>=256)return;if(!rowCells.has(pos.r))rowCells.set(pos.r,[]);rowCells.get(pos.r).push(pos.c);cols.add(pos.c);});
  const colList=[...cols].sort((a,b)=>a-b),headerCandidates=[],headerDetails=[];
  const starts=new Set([...rowCells.keys()]);
  for(const r of [...starts])if(r>0&&canContinueHeader(ws,r-1,colList,merges,X))starts.add(r-1);
  for(const r of [...starts].sort((a,b)=>a-b)){
   checkTime(start);
   let last=r;
   if(!canContinueHeader(ws,r,colList,merges,X)&&bandColumns(ws,r,r,colList,merges,X).filter(c=>c.field).length<2)continue;
   while(last-r<2&&canContinueHeader(ws,last+1,colList,merges,X))last++;
   const rawCols=bandColumns(ws,r,last,colList,merges,X),columns=rawCols.filter(c=>c.field).map(c=>({column:c.column,columnLetter:c.columnLetter,label:c.label,normalizedHeader:c.normalizedHeader,field:c.field,usage:c.usage}));
   if(columns.length<2)continue;
   if(headerCandidates.some(h=>h.row<=r+1&&h.endRow>=last+1))continue;
   const duplicate=new Set(columns.map(c=>c.field)).size!==columns.length||rawCols.some(c=>c.status==='ambiguous');
   const h={row:r+1,endRow:last+1,columns,duplicate,missingRequired:required.filter(k=>!columns.some(c=>c.field===k))};headerCandidates.push(h);
   if(!h.missingRequired.length)headerDetails.push(h);
  }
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
function sheetStats(sheet){return {...sheet,rows:0,actualDataRows:0,candidateRows:0,uniqueProductIds:0,variationCount:0,variationRows:0,blankRows:0,nonProductRows:0,readyCount:0,reviewCount:0,errorCount:0,repeatedHeaderRows:0};}
function analyze(wb,X,sheets,start,budget,metadataOnly){
 const rows=[],stats=sheets.map(sheetStats);
 for(const s of stats){
  if(s.role!=='product')continue;
  const ws=wb.Sheets[s.name]||{},initial=s.headerDetails[0],columns=new Map(initial.columns.filter(c=>importField(c.field)).map(c=>[c.field,c.column-1]));
  if(initial.duplicate){rows.push({sheet:s.name,row:initial.row,source:{},status:'error',message:'ヘッダーが重複しています'});continue;}
  const needed=new Set(columns.values()),byRow=new Map();
  // Sparse iteration only. !ref/!fullref area never drives per-cell work.
  scanCells(ws,X,start,budget,(c,pos)=>{
   if(pos.r<(initial.endRow??initial.row)||!needed.has(pos.c))return;
   if(!byRow.has(pos.r))byRow.set(pos.r,new Map());byRow.get(pos.r).set(pos.c,c);
  });
  let map=columns,headerRows=0,lastRow=(initial.endRow??initial.row)-1;const occupied=new Set();
  for(const [ri,cells]of [...byRow].sort((a,b)=>a[0]-b[0])){
   checkTime(start);lastRow=Math.max(lastRow,ri);
   const found={};let duplicate=false;
   for(const [ci,c]of cells){if(c.f||c.F||typeof c.v!=='string')continue;const k=aliases[norm(c.v)];if(k){if(k in found)duplicate=true;found[k]=ci;}}
   if(['externalId','name','price'].every(k=>k in found)){
    headerRows++;s.repeatedHeaderRows++;if(headerRows>LIMITS.headerSegments)throw Error('繰り返しヘッダーは256区間以下にしてください');occupied.add(ri);if(!s.headers.includes(ri+1)){s.headers.push(ri+1);s.headerDetails.push({row:ri+1,columns:[...cells].filter(([,c])=>typeof c.v==='string'&&aliases[norm(c.v)]).map(([ci,c])=>({column:ci+1,label:String(c.v).split('※')[0].trim(),field:aliases[norm(c.v)]})),duplicate});}
    if(duplicate){rows.push({sheet:s.name,row:ri+1,source:{},status:'error',message:'ヘッダーが重複しています'});map=null;}else map=new Map(Object.entries(found).filter(([field])=>importField(field)));continue;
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
   if(status==='ready')try{confirmedPrice(clean);}catch(e){status='review';message=e.message;}
   rows.push({sheet:s.name,row:ri+1,source:clean,status,message});s.rows++;
   if(source.externalId&&source.name)s.candidateRows++;
   if(rows.length>LIMITS.candidateRows)throw Error('実商品データは5000行以下にしてください');
  }
  let declaredLast=lastRow;
  try{if(s.range)declaredLast=Math.max(lastRow,X.utils.decode_range(s.range).e.r);}catch{throw Error('シート範囲の形式が不正です');}
  if(declaredLast>1048575)throw Error('Excelの最大行数を超えています');
  // Blank means no content/formula in the mapped product columns; formatting is ignored.
  s.blankRows=Math.max(0,declaredLast-((initial.endRow??initial.row)-1)-occupied.size);
 }
 const dedup=duplicateRows(rows);
 const summarize=rr=>({uniqueProductIds:new Set(rr.map(r=>r.source.externalId).filter(Boolean)).size,variationCount:new Set(rr.filter(r=>r.source.externalId&&r.source.variationId).map(r=>JSON.stringify([r.source.externalId,r.source.variationId]))).size,variationRows:rr.filter(r=>r.source.variationId).length,readyCount:rr.filter(r=>r.status==='ready').length,reviewCount:rr.filter(r=>r.status==='review').length,errorCount:rr.filter(r=>r.status==='error').length});
 for(const s of stats)Object.assign(s,summarize(dedup.filter(r=>r.sheet===s.name)));
 const summary={actualDataRows:stats.reduce((n,s)=>n+s.actualDataRows,0),candidateRows:stats.reduce((n,s)=>n+s.candidateRows,0),blankRows:stats.reduce((n,s)=>n+s.blankRows,0),nonProductRows:stats.reduce((n,s)=>n+s.nonProductRows,0),...summarize(dedup),materializedCellsScanned:budget.cells,estimatedCellBytes:budget.bytes,importableCount:dedup.filter(r=>r.status==='ready').length,importableScope:'file-validation-only',withheldRows:dedup.filter(r=>r.status!=='ready').length};

 summary.requiredRecognition=stats.filter(s=>s.role==='product').map(s=>({sheet:s.name,headerRows:s.headers,fields:required.map(field=>({field,recognized:s.headerDetails.some(h=>h.columns.some(c=>c.field===field)),columns:[...new Set(s.headerDetails.flatMap(h=>h.columns.filter(c=>c.field===field).map(c=>c.columnLetter||X.utils.encode_col(c.column-1))))]}))}));
 summary.excludedRowReasons=[{reason:'blank-product-columns',count:summary.blankRows},{reason:'non-product-row',count:summary.nonProductRows},{reason:'repeated-header',count:stats.reduce((n,s)=>n+s.repeatedHeaderRows,0)}];
 summary.excludedRows=summary.excludedRowReasons.reduce((n,r)=>n+r.count,0);
 summary.excludedSheets=stats.filter(s=>s.role!=='product').map(s=>({sheet:s.name,reason:'reference-or-non-target-sheet',dataRows:null}));
 summary.withheldReasons=Object.entries(dedup.filter(r=>r.status!=='ready').reduce((counts,r)=>{const reason=r.message||'確認が必要です';counts[reason]=(counts[reason]||0)+1;return counts;},{})).map(([reason,count])=>({reason,count}));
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

export function diagnoseHeaderBand(bytes,name,X,options){
 const started=now();signature(bytes,name);if(/\.xlsx$/i.test(name))checkZip(bytes);
 const {sheetName,startRow,endRow,confirmHeaderOnly,startColumn=1,endColumn=40}=options||{};
 if(confirmHeaderOnly!==true||typeof sheetName!=='string'||!Number.isInteger(startRow)||!Number.isInteger(endRow)||startRow<1||endRow<startRow||endRow>LIMITS.headerRows||endRow-startRow>2)throw Error('見出しのみの1〜3行を明示確認してください（先頭256行以内）');
 if(!Number.isInteger(startColumn)||!Number.isInteger(endColumn)||startColumn<1||endColumn<startColumn||endColumn>256)throw Error('診断列はA〜IVの有効な範囲で指定してください');
 let wb;try{wb=X.read(new Uint8Array(bytes),{type:'array',sheets:[sheetName],sheetRows:Math.min(endRow+1,LIMITS.headerRows),cellFormula:true,cellNF:true,cellHTML:false,cellStyles:false,sheetStubs:false,bookVBA:false,bookDeps:false,dense:false});}catch{throw Error('診断用のExcelを読み取れません');}
 const ws=wb.Sheets[sheetName];if(!ws)throw Error('指定シートが見つかりません');
 const merges=headerMerges(ws),budget={cells:0,bytes:0};
 scanCells(ws,X,started,budget,()=>{});
 const cols=Array.from({length:endColumn-startColumn+1},(_,i)=>startColumn-1+i),idCols=cols.filter(c=>{for(let r=startRow-1;r<endRow;r++){const t=headerText(anchorCell(ws,r,c,merges,X).cell);if(t&&aliases[norm(t.text)]==='externalId')return true;}return false;});
 if(!idCols.length)throw Error('商品IDの見出しを含む範囲だけを診断してください');
 for(let r=startRow-1;r<endRow;r++){
  for(const c of idCols){const t=headerText(anchorCell(ws,r,c,merges,X).cell);if(t?.text.trim()&&aliases[norm(t.text)]!=='externalId')throw Error('商品データ行の可能性があるため見出し文字列を出力しません');}
  for(const c of cols){const cell=ws[X.utils.encode_cell({r,c})];if(cell?.f||cell?.F)throw Error('数式を含む行の文字列診断は行いません');
   if(cell?.t==='n'||cell?.t==='b'||cell?.t==='d'||typeof cell?.v==='string'&&/^\s*[+-]?[0-9][0-9,.]*(?:円)?\s*$/.test(cell.v))throw Error('数値等のデータ行の可能性があるため出力しません');
  }
 }
 const columns=bandColumns(ws,startRow-1,endRow-1,cols,merges,X,true).map(column=>({
  ...column,
  isBlank:column.cells.every(cell=>cell.rawHeader===null||cell.rawHeader===''),
  cells:column.cells.map(cell=>({...cell,escapedHeader:cell.rawHeader===null||cell.rawHeader===undefined?null:JSON.stringify(cell.rawHeader),containsLineBreak:typeof cell.rawHeader==='string'&&/[\r\n]/.test(cell.rawHeader),hasRequiredMark:typeof cell.rawHeader==='string'&&/必須|[※*]/.test(cell.rawHeader)})),
  mergedCells:merges.filter(m=>m.s.r<=endRow-1&&m.e.r>=startRow-1&&m.s.c<=column.column-1&&m.e.c>=column.column-1).map(m=>({range:X.utils.encode_range(m),anchor:X.utils.encode_cell(m.s)}))
 })),fields=columns.filter(c=>c.field).map(c=>c.field);
 const surrounding=[];
 for(let r=Math.max(0,startRow-2);r<=Math.min(endRow,LIMITS.headerRows-1);r++){
  const cells=[];for(const c of cols){const cell=ws[X.utils.encode_cell({r,c})];if(cell)cells.push({address:X.utils.encode_cell({r,c}),type:cell.t??'unknown',hasValue:hasData(cell),hasFormula:!!(cell.f||cell.F)});}
  surrounding.push({row:r+1,scope:r>=startRow-1&&r<endRow?'confirmed-header':'structure-only',cells});
 }
 return {diagnosticVersion:'header-band-1',sheetName,range:ws['!fullref']||ws['!ref']||null,headerBand:{startRow,endRow,startColumn,endColumn,startColumnLetter:X.utils.encode_col(startColumn-1),endColumnLetter:X.utils.encode_col(endColumn-1)},columnCount:columns.length,columns,
 missingRequired:required.filter(k=>!fields.includes(k)),duplicateFields:fields.filter((k,i)=>fields.indexOf(k)!==i),
 merges:merges.filter(m=>m.s.r<=endRow-1&&m.e.r>=startRow-1).map(m=>({range:X.utils.encode_range(m),anchor:X.utils.encode_cell(m.s),rows:m.e.r-m.s.r+1,columns:m.e.c-m.s.c+1})),surrounding,elapsedMs:Math.round((now()-started)*10)/10};
}
