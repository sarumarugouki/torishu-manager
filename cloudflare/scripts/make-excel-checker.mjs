import fs from 'node:fs/promises';
const vendor=await fs.readFile('public/vendor/xlsx.full.min.js','utf8');
const model=(await fs.readFile('public/catalog-model.js','utf8')).replace(/\bexport\s+/g,'');
const parser=(await fs.readFile('public/excel-parser.js','utf8')).replace(/^import .*;\n/,'').replace(/\bexport\s+/g,'');
const safe=s=>s.replace(/<\/script/gi,'<\\/script');
const logic=`
document.querySelector('input').onchange=async ev=>{
 const out=document.querySelector('pre');out.textContent='解析中…';
 try{
  const file=ev.target.files[0],bytes=await file.arrayBuffer();signature(bytes,file.name);
  const wb=XLSX.read(new Uint8Array(bytes),{type:'array',cellFormula:true,cellNF:true,cellHTML:false,bookVBA:false,bookDeps:false,sheetRows:100});
  const sheets=wb.SheetNames.map(name=>{const ws=wb.Sheets[name],headers=[];
   if(ws?.['!ref']){const range=XLSX.utils.decode_range(ws['!ref']);for(let ri=range.s.r;ri<=Math.min(range.e.r,99);ri++){
    const fields=[];for(let ci=range.s.c;ci<=Math.min(range.e.c,255);ci++){const c=ws[XLSX.utils.encode_cell({r:ri,c:ci})];if(c&&!c.f&&aliases[norm(c.v)])fields.push({column:ci+1,label:String(c.v),field:aliases[norm(c.v)]});}
    if(['externalId','name','price'].every(k=>fields.some(f=>f.field===k)))headers.push({row:ri+1,columns:fields});
   }}return {sheet:name,range:ws?.['!fullref']||ws?.['!ref']||null,headers};});
  let analysis;try{const parsed=readExcel(bytes,file.name,XLSX);analysis={candidateRows:parsed.rows.length,statusCounts:Object.fromEntries(['ready','review','error'].map(k=>[k,parsed.rows.filter(r=>r.status===k).length]))};}catch(e){analysis={error:e.message};}
  out.textContent=JSON.stringify({format:file.name.toLowerCase().endsWith('.xlsx')?'xlsx':'xls',sizeBytes:file.size,sheets,analysis,note:'商品名・商品ID・価格などのデータ行は出力していません。シート名に個人情報があれば共有前に伏せてください。'},null,2);
 }catch(e){out.textContent='解析できません：'+e.message;}
};
`;
const html='<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; connect-src \'none\'; img-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'"><title>TORISHU Excel構造確認</title><style>body{font-family:system-ui;background:#faf8f1;color:#39252b;max-width:1000px;margin:30px auto;padding:16px}h1{color:#651a30}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:white;padding:20px;border:1px solid #ddd}input{display:block;margin:20px 0}</style><h1>TORISHU Excel構造確認</h1><p>ファイルはこのブラウザ内で読み取ります。外部通信・アップロード・DB保存はしません。数式・マクロは実行しません。</p><p>8MB以下のXLS / XLSXを選択してください。結果はシート名・ヘッダー・件数のみです。</p><input type="file" accept=".xls,.xlsx"><pre role="status">ファイルを選択してください</pre><p>SheetJS Community Edition -- https://sheetjs.com/ / Copyright (C) 2012-present SheetJS LLC / Apache License 2.0。LICENSE-sheetjs.txtを同梱。</p><script>'+safe(vendor)+'</script><script>'+safe(model+'\n'+parser+'\n'+logic)+'</script></html>';
await fs.mkdir('excel-checker',{recursive:true});await fs.writeFile('excel-checker/index.html',html);await fs.copyFile('public/vendor/LICENSE-sheetjs.txt','excel-checker/LICENSE-sheetjs.txt');
console.log('Offline structure checker built; no input files processed or uploaded');
