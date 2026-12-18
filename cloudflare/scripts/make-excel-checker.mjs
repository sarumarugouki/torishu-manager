import fs from 'node:fs/promises';
const vendor=await fs.readFile('public/vendor/xlsx.full.min.js','utf8');
const model=(await fs.readFile('public/catalog-model.js','utf8')).replace(/\bexport\s+/g,'');
const parser=(await fs.readFile('public/excel-parser.js','utf8')).replace(/^import .*;\n/,'').replace(/\bexport\s+/g,'');
const safe=s=>s.replace(/<\/script/gi,'<\\/script');
const handler=`
self.onmessage=ev=>{
 const start=performance.now();
 try{if(ev.data.diagnose){self.postMessage({diagnostic:diagnoseHeaderBand(ev.data.bytes,ev.data.name,self.XLSX,ev.data.diagnose)});}else{const result=readExcel(ev.data.bytes,ev.data.name,self.XLSX,{metadataOnly:true});self.postMessage({result});}}
 catch(e){self.postMessage({error:e.message,sheets:e.sheets,elapsedMs:Math.round(performance.now()-start)});}
};
`;
const workerSource=vendor+'\n'+model+'\n'+parser+'\n'+handler;
const logic='const WORKER_SOURCE='+JSON.stringify(workerSource)+';\n'+`
let active=null,generation=0,lastDiagnostic=null;
const fileInput=document.querySelector('input[type=file]');
async function run(diagnose=null){
 lastDiagnostic=null;document.querySelector('#saveDiagnostic').disabled=true;const id=++generation,out=document.querySelector('pre');if(active){active.worker.terminate();URL.revokeObjectURL(active.url);clearTimeout(active.timer);active=null;}
 const file=fileInput.files[0];if(!file){out.textContent='ファイルを選択してください';return;}
 if(!/\\.(xls|xlsx)$/i.test(file.name)||file.size>8*1024*1024){out.textContent='8MB以下のXLS / XLSXを選択してください';return;}
 out.textContent='解析中…（Web Worker、最大45秒）';const started=performance.now();
 try{
  const bytes=await file.arrayBuffer();if(id!==generation)return;
  const url=URL.createObjectURL(new Blob([WORKER_SOURCE],{type:'text/javascript'})),worker=new Worker(url);
  const finish=data=>{if(id!==generation)return;clearTimeout(active?.timer);worker.terminate();URL.revokeObjectURL(url);active=null;
   const result=data.result,sheets=result?.sheets??data.sheets??[];
   if(sheets.length){const select=document.querySelector('#diagnosticSheet'),prior=select.value;select.replaceChildren();for(const s of sheets){const o=document.createElement('option');o.value=s.name;o.textContent=s.name;select.append(o);}select.value=sheets.some(s=>s.name===prior)?prior:sheets.find(s=>s.name==='商品情報一括編集')?.name??sheets[0].name;}
   const output=data.diagnostic?{checkerVersion:'1.2-import-5',diagnostic:data.diagnostic,elapsedMs:Math.round((performance.now()-started)*10)/10,note:'利用者が確認した見出し範囲のみ。周辺行は型とセル構造だけで、値を含みません。'}:
    {checkerVersion:'1.2-import-5',format:file.name.toLowerCase().endsWith('.xlsx')?'xlsx':'xls',sizeBytes:file.size,sheetCount:sheets.length||null,sheets,
     analysis:result?{...result.summary,statusCounts:{ready:result.summary.readyCount,review:result.summary.reviewCount,error:result.summary.errorCount},workerElapsedMs:result.elapsedMs}:{error:data.error},
     elapsedMs:Math.round((performance.now()-started)*10)/10,note:'データ行の値は出力しません。取込可能はファイル検証通過件数で、DB照合・管理単位確認・保存は別操作です。除外行は対象シートの必要列基準、参照シートは別集計です。'};
   out.textContent=JSON.stringify(output,null,2);lastDiagnostic=(data.diagnostic||data.result)?output:null;document.querySelector('#saveDiagnostic').disabled=!lastDiagnostic;
  };
  const timer=setTimeout(()=>finish({error:'解析が45秒を超えました'}),45000);active={worker,url,timer};
  worker.onmessage=e=>finish(e.data);worker.onerror=()=>finish({error:'解析Workerを実行できません'});
  worker.postMessage({name:file.name,bytes,diagnose},[bytes]);
 }catch{if(id===generation)out.textContent='ファイルを読み込めませんでした';}
}
document.querySelector('#saveDiagnostic').onclick=()=>{
 if(!lastDiagnostic)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(lastDiagnostic,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=lastDiagnostic.diagnostic?'torishu-header-diagnostic.json':'torishu-excel-analysis.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
fileInput.onchange=()=>{document.querySelector('#headerConsent').checked=false;run();};
document.querySelector('#diagnose').onclick=()=>{
 if(!document.querySelector('#headerConsent').checked){document.querySelector('pre').textContent='指定した範囲が見出しだけであることを確認してください';return;}
 run({sheetName:document.querySelector('#diagnosticSheet').value,startRow:Number(document.querySelector('#headerStart').value),endRow:Number(document.querySelector('#headerEnd').value),confirmHeaderOnly:true,startColumn:1,endColumn:40});
};
`;
const html='<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; worker-src blob:; style-src \'unsafe-inline\'; connect-src \'none\'; img-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'"><title>TORISHU Excel構造確認（見出し診断版）</title><style>body{font-family:system-ui;background:#faf8f1;color:#39252b;max-width:1000px;margin:30px auto;padding:16px}h1{color:#651a30}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:white;padding:20px;border:1px solid #ddd}input{display:block;margin:20px 0}</style><h1>TORISHU Excel構造確認（見出し診断版）</h1><p>このブラウザのWeb Worker内で読み取ります。外部通信・アップロード・DB保存はありません。数式・マクロ・リンクを実行しません。</p><p>8MB以下のXLS / XLSXを選択してください。シート構成・実ヘッダー・商品行の件数・解析時間を表示します。実際の商品名・商品ID・価格などのデータ行は表示しません。</p><input type="file" accept=".xls,.xlsx"><section><h2>見出しだけの診断（通常解析で不足が出た場合）</h2><p>Excelで見出しと確認できた1〜3行だけを指定してください。商品データ行を含めないでください。原文を出すのはこの範囲だけで、前後は型・結合等の構造だけを表示します。</p><label>シート<select id="diagnosticSheet"></select></label><label>開始行<input id="headerStart" type="number" min="1" max="256" value="4"></label><label>終了行<input id="headerEnd" type="number" min="1" max="256" value="4"></label><label><input id="headerConsent" type="checkbox">指定範囲は見出しだけで、商品データ行を含まないことを確認しました</label><p>診断対象列：A〜AN（全40列・空欄も出力）。4行目だけなら開始・終了とも4にしてください。原文の改行・マーク・注記はそのまま保持します。</p><button id="diagnose">見出し範囲だけを診断</button><button id="saveDiagnostic" disabled>解析・診断結果をJSON保存</button></section><pre role="status">ファイルを選択してください</pre><p>SheetJS Community Edition -- https://sheetjs.com/ / Copyright (C) 2012-present SheetJS LLC / Apache License 2.0。LICENSE-sheetjs.txtを同梱。</p><script>'+safe(logic)+'</script></html>';
await fs.mkdir('excel-checker',{recursive:true});await fs.writeFile('excel-checker/index.html',html);await fs.copyFile('public/vendor/LICENSE-sheetjs.txt','excel-checker/LICENSE-sheetjs.txt');
console.log('Offline sparse structure checker built; no private files processed or uploaded');
