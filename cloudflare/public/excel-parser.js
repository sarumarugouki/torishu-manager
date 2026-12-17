import {sourceRow,duplicateRows} from './catalog-model.js';
const aliases={
 '商品ID':'externalId','バリエーションID':'variationId','商品名':'name',
 'バリエーション(種別1)':'variation1','バリエーション(種別2)':'variation2',
 '商品コード':'code','バーコード':'barcode','カテゴリー':'category','カテゴリ':'category',
 '価格':'price','販売価格':'price','価格2':'price2','価格設定':'priceMode','税設定':'tax',
 '適用税率':'taxRate','原価':'cost','削除設定':'deleted','表示/非表示':'visibility','販売単位':'salesUnit'
};
const norm=s=>String(s??'').normalize('NFKC').replace(/[\s\u3000]/g,'').replace(/※.*$/,'').replace(/\*$/,'');
export function signature(bytes,name){
 const a=new Uint8Array(bytes),xls=/\.xls$/i.test(name),xlsx=/\.xlsx$/i.test(name);
 if(a.length<8||a.length>8*1024*1024||!xls&&!xlsx)throw Error('8MB以下の.xls/.xlsxを指定してください');
 const ole=[208,207,17,224,161,177,26,225].every((v,i)=>a[i]===v);
 const zip=a[0]===80&&a[1]===75&&a[2]===3&&a[3]===4;
 if(xls&&!ole||xlsx&&!zip)throw Error('拡張子とExcelのファイル形式が一致しません');
 return xls?'xls':'xlsx';
}
function textCell(cell,X){
 if(!cell)return {value:null};if(cell.f||cell.F)return {value:null,error:'数式セルは取り込みません'};
 if(cell.t==='e')return {value:null,error:'Excelエラーです'};
 if(cell.t==='n'){
  if(!Number.isSafeInteger(cell.v)||cell.v<0)return {value:null,error:'数値セルの精度・形式を確認してください'};
  // Formatted zero padding is retained. Lost zeros in General cannot be recovered.
  return {value:X.utils.format_cell(cell),numeric:true,format:cell.z};
 }
 if(cell.t!=='s'&&cell.t!=='str'&&cell.t!=='z')return {value:null,error:'セル型が未対応です'};
 return {value:cell.v==null?null:String(cell.v)};
}
export function parseWorkbook(wb,X){
 if(wb.SheetNames.length>30)throw Error('シート数は30以下にしてください');
 const rows=[],sheets=[];let cellCount=0;
 for(const sheetName of wb.SheetNames){
  const ws=wb.Sheets[sheetName];if(!ws||!ws['!ref']){sheets.push({name:sheetName,headers:[],rows:0});continue;}
  const range=X.utils.decode_range(ws['!ref']);
  if(range.e.r>20000||range.e.c>255)throw Error('シート範囲が上限を超えています');
  cellCount+=(range.e.r-range.s.r+1)*(range.e.c-range.s.c+1);if(cellCount>1000000)throw Error('セル数が上限を超えています');
  let map=null;const found=[];let count=0;
  for(let ri=range.s.r;ri<=range.e.r;ri++){
   const headers={};let duplicate=false;
   for(let ci=range.s.c;ci<=range.e.c;ci++){
    const c=ws[X.utils.encode_cell({r:ri,c:ci})];const key=aliases[norm(c?.v)];
    if(key){if(key in headers)duplicate=true;headers[key]=ci;}
   }
   if('externalId'in headers&&'name'in headers&&'price'in headers){
    found.push(ri+1);map=duplicate?null:headers;
    if(duplicate)rows.push({sheet:sheetName,row:ri+1,source:{},status:'error',message:'ヘッダーが重複しています'});continue;
   }
   if(!map)continue;
   const source={},issues=[];let nonempty=false;
   for(const [key,ci]of Object.entries(map)){
    const c=ws[X.utils.encode_cell({r:ri,c:ci})],v=textCell(c,X);source[key]=v.numeric&&['price','price2','cost'].includes(key)?String(c.v):v.value;
    if(v.value!==null&&v.value!=='')nonempty=true;if(v.error)issues.push(key+':'+v.error);
    if(['externalId','variationId','code','barcode'].includes(key)&&v.numeric&&(!/^0+$/.test(v.format||'')))issues.push(key+':数値セルのため先頭ゼロ・桁数を確認してください');
   }
   if(!nonempty&&!issues.length)continue;
   // Description/example rows are not imported without a stable external ID.
   if(!source.externalId&&!source.name)continue;
   let status=issues.length?'review':'ready',message=issues.join(' / '),clean;
   try{clean=sourceRow(source);}catch(e){clean=source;status='review';message=[message,e.message].filter(Boolean).join(' / ');}
   rows.push({sheet:sheetName,row:ri+1,source:clean,status,message});count++;
   if(rows.length>5000)throw Error('商品候補は5000行以下にしてください');
  }
  sheets.push({name:sheetName,headers:found,rows:count});
 }
 return {sheets,rows:duplicateRows(rows)};
}
export function readExcel(bytes,name,X){
 signature(bytes,name);
 const wb=X.read(new Uint8Array(bytes),{type:'array',cellFormula:true,cellNF:true,cellHTML:false,cellStyles:false,bookVBA:false,bookDeps:false,sheetRows:20002,WTF:false});
 return parseWorkbook(wb,X);
}
