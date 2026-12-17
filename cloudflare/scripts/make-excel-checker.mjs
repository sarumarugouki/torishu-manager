import fs from 'node:fs/promises';
const vendor=await fs.readFile('public/vendor/xlsx.full.min.js','utf8');
const model=(await fs.readFile('public/catalog-model.js','utf8')).replace(/\bexport\s+/g,'');
const parser=(await fs.readFile('public/excel-parser.js','utf8')).replace(/^import .*;\n/,'').replace(/\bexport\s+/g,'');
const safe=s=>s.replace(/<\/script/gi,'<\\/script');
const handler=`
self.onmessage=ev=>{
 const start=performance.now();
 try{const result=readExcel(ev.data.bytes,ev.data.name,self.XLSX,{metadataOnly:true});self.postMessage({result});}
 catch(e){self.postMessage({error:e.message,sheets:e.sheets,elapsedMs:Math.round(performance.now()-start)});}
};
`;
const workerSource=vendor+'\n'+model+'\n'+parser+'\n'+handler;
const logic='const WORKER_SOURCE='+JSON.stringify(workerSource)+';\n'+`
let active=null,generation=0;
document.querySelector('input').onchange=async ev=>{
 const id=++generation;const out=document.querySelector('pre');if(active){active.worker.terminate();URL.revokeObjectURL(active.url);clearTimeout(active.timer);active=null;}
 out.textContent='解析中…（Web Worker、最大45秒）';
 const file=ev.target.files[0];if(!file)return;
 if(!/\\.(xls|xlsx)$/i.test(file.name)||file.size>8*1024*1024){out.textContent='8MB以下のXLS / XLSXを選択してください';return;}
 const started=performance.now();
 try{
  const bytes=await file.arrayBuffer();if(id!==generation)return;const url=URL.createObjectURL(new Blob([WORKER_SOURCE],{type:'text/javascript'})),worker=new Worker(url);
  const finish=data=>{if(id!==generation)return;clearTimeout(active?.timer);worker.terminate();URL.revokeObjectURL(url);active=null;
   const result=data.result;
   out.textContent=JSON.stringify({checkerVersion:'1.2-sparse-2',format:file.name.toLowerCase().endsWith('.xlsx')?'xlsx':'xls',sizeBytes:file.size,sheetCount:result?.sheets?.length??data.sheets?.length??null,sheets:result?.sheets??data.sheets??[],analysis:result?{...result.summary,statusCounts:{ready:result.summary.readyCount,review:result.summary.reviewCount,error:result.summary.errorCount},workerElapsedMs:result.elapsedMs}:{error:data.error},elapsedMs:Math.round((performance.now()-started)*10)/10,note:'実データ行数は商品対象シートのIDまたは商品名がある行。空白行はヘッダー以降の対応列に値・数式がない行（書式を除く）。補助シートはrole=referenceとして商品件数に含めません。データ行の値は出力しません。'},null,2);
  };
  const timer=setTimeout(()=>finish({error:'解析が45秒を超えました'}),45000);active={worker,url,timer};
  worker.onmessage=e=>finish(e.data);worker.onerror=()=>finish({error:'解析Workerを実行できません'});
  worker.postMessage({name:file.name,bytes},[bytes]);
 }catch{if(id===generation)out.textContent='ファイルを読み込めませんでした';}
};
`;
const html='<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; worker-src blob:; style-src \'unsafe-inline\'; connect-src \'none\'; img-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'"><title>TORISHU Excel構造確認（疎解析版）</title><style>body{font-family:system-ui;background:#faf8f1;color:#39252b;max-width:1000px;margin:30px auto;padding:16px}h1{color:#651a30}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:white;padding:20px;border:1px solid #ddd}input{display:block;margin:20px 0}</style><h1>TORISHU Excel構造確認（疎解析版）</h1><p>このブラウザのWeb Worker内で読み取ります。外部通信・アップロード・DB保存はありません。数式・マクロ・リンクを実行しません。</p><p>8MB以下のXLS / XLSXを選択してください。シート構成・実ヘッダー・商品行の件数・解析時間を表示します。実際の商品名・商品ID・価格などのデータ行は表示しません。</p><input type="file" accept=".xls,.xlsx"><pre role="status">ファイルを選択してください</pre><p>SheetJS Community Edition -- https://sheetjs.com/ / Copyright (C) 2012-present SheetJS LLC / Apache License 2.0。LICENSE-sheetjs.txtを同梱。</p><script>'+safe(logic)+'</script></html>';
await fs.mkdir('excel-checker',{recursive:true});await fs.writeFile('excel-checker/index.html',html);await fs.copyFile('public/vendor/LICENSE-sheetjs.txt','excel-checker/LICENSE-sheetjs.txt');
console.log('Offline sparse structure checker built; no private files processed or uploaded');
