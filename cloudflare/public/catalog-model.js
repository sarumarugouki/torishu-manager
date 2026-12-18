// Shared validation: browser preview and server. No workbook/raw file is sent to Workers.
export const UNITS=['本','個','パック','kg','g','袋','箱'];
export const SOURCE_FIELDS=['externalId','variationId','name','variation1','variation2','code','barcode','category','price','price2','priceMode','tax','taxRate','cost','deleted','visibility','salesUnit','taxPriceMode'];
export const externalKey=r=>JSON.stringify([r.externalId,r.variationId]);
export const canonical=v=>JSON.stringify(v&&typeof v==='object'?Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
export function sourceRow(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!SOURCE_FIELDS.includes(k)))throw Error('外部商品の項目が不正です');
 const r={};for(const k of SOURCE_FIELDS){const v=raw[k]??null;if(v!==null&&(typeof v!=='string'||v.length>500||/[\u0000-\u0008]/.test(v)))throw Error('外部商品は500文字以内の文字列で指定してください');r[k]=v;}
 if(!r.externalId?.trim()||!r.name?.trim())throw Error('商品IDと商品名が必要です');
 r.externalId=r.externalId.trim();r.variationId=(r.variationId||'').trim();r.name=r.name.trim();
 if(!r.variationId&&(r.variation1||r.variation2))throw Error('バリエーションIDが未設定です');
 return r;
}
export function confirmedPrice(r){
 if(r.deleted&&r.deleted!=='削除しない')throw Error('削除指定は自動反映しません');
 if(r.priceMode!=='通常')throw Error('部門打ち・量り売りは要確認です');
 if(r.taxPriceMode&&r.taxPriceMode!=='統一した価格を設定')throw Error('税率別価格の設定は要確認です');
 if(r.price2!==null&&r.price2!=='')throw Error('複数税率価格は要確認です');
 if(r.tax!=='内税'&&r.taxRate!=='非課税')throw Error('税設定不明・外税価格は税込換算を推測しません');
 if(r.price===null||!/^\d+$/.test(r.price))throw Error('販売価格を確定できません');
 const p=Number(r.price);if(!Number.isSafeInteger(p)||p<0||p>100000000)throw Error('販売価格が範囲外です');return p;
}
export function duplicateRows(rows){
 const counts=new Map();for(const r of rows){if(!r.source?.externalId)continue;const k=externalKey(r.source);counts.set(k,(counts.get(k)||0)+1);}
 return rows.map(r=>counts.get(externalKey(r.source))>1?{...r,status:'error',message:'同じ商品ID・バリエーションIDが複数あります'}:r);
}
