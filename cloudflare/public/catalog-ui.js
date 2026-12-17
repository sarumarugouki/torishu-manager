import {LIMITS} from './excel-parser.js';
import {externalKey} from './catalog-model.js';
const e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const names={new:'新規',update:'更新',unchanged:'変更なし',review:'要確認',error:'エラー',ready:'解析済み'};
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(n=>n.toString(16).padStart(2,'0')).join('');
export async function parseFile(file){
 if(!/\.(xls|xlsx)$/i.test(file.name)||file.size>LIMITS.fileBytes)throw Error('8MB以下の.xls/.xlsxを指定してください');
 const bytes=await file.arrayBuffer(),fileHash=await sha(bytes);
 return new Promise((resolve,reject)=>{
  const w=new Worker(new URL('./excel-worker.js',import.meta.url)),timer=setTimeout(()=>finish('解析が45秒を超えました'),LIMITS.timeoutMs);
  const finish=(err,r)=>{clearTimeout(timer);w.terminate();err?reject(Error(err)):resolve({...r,fileHash});};
  w.onerror=()=>finish('Excel解析を開始できません');
  w.onmessage=ev=>{if(ev.data.ready)w.postMessage({name:file.name,bytes},[bytes]);else finish(ev.data.error,ev.data.result);};
 });
}
export function openCatalogImport(rt,refresh){
 const d=document.createElement('dialog');d.className='catalog-dialog';document.body.append(d);
 d.innerHTML='<h2>商品データ連携</h2><p>Excelはブラウザ内で解析。原本・マクロは送信・実行しません。独自チェックは再取込で保持します。</p><p>新規商品の管理対象はすべてOFFです。管理単位を選び、登録後に商品IDを確認して日報・仕込み対象を設定してください。</p><div data-drop tabindex="0">.xls/.xlsxをドロップ<input type="file" multiple accept=".xls,.xlsx"></div><label><input type="checkbox" data-correction>過去内容への訂正取込</label><div data-sheets></div><p data-status role="status"></p><div class="tablewrap"><table><thead><tr><th>対象</th><th>シート/行</th><th>商品ID/バリエーションID</th><th>商品名</th><th>管理単位 / 既存商品ID</th><th>判定</th></tr></thead><tbody></tbody></table></div><div class="actions"><button data-preview>取込プレビュー</button><button data-save disabled>確認した内容を登録</button><button data-history>取込履歴</button><button data-close>閉じる</button></div><p>SheetJS Community Edition © SheetJS LLC / Apache-2.0。<a href="/vendor/LICENSE-sheetjs.txt" target="_blank" rel="noopener">ライセンス</a></p>';
 let rows=[],plans=[],pending=null,busy=false,filesCount=0;
 const status=t=>d.querySelector('[data-status]').textContent=t,api=r=>'stores/'+rt.membership.store_id+'/'+r;
 const invalidate=()=>{plans=[];pending=null;d.querySelector('[data-save]').disabled=true;};
 function draw(){
  d.querySelector('tbody').innerHTML=rows.map((x,i)=>'<tr><td><input data-check="'+i+'" type="checkbox" '+(x.selected?'checked':'')+' '+(x.status==='ready'?'':'disabled')+'></td><td>'+e(x.sheet)+' / '+x.row+'</td><td>'+e(x.source.externalId)+' / '+e(x.source.variationId)+'</td><td>'+e(x.source.name)+'<br><small>コード:'+e(x.source.code)+' / バーコード:'+e(x.source.barcode)+'</small></td><td><select data-unit="'+i+'"><option value="">管理単位を選択</option>'+['本','個','パック','kg','g','袋','箱'].map(u=>'<option '+(x.unit===u?'selected':'')+'>'+u+'</option>').join('')+'</select><select data-link="'+i+'"><option value="">新規登録</option>'+rt.repo.snapshot.products.map(p=>'<option value="'+e(p.id)+'" '+(x.linkId===p.id?'selected':'')+'>'+e(p.code+' / '+p.name+' / '+p.id)+'</option>').join('')+'</select></td><td data-result="'+i+'">'+e(names[x.status])+' '+e(x.message)+'</td></tr>').join('');
  d.querySelectorAll('[data-check],[data-unit],[data-link]').forEach(el=>el.onchange=()=>{const kind=el.hasAttribute('data-check')?'check':el.hasAttribute('data-unit')?'unit':'link',x=rows[Number(el.dataset[kind])];if(kind==='check')x.selected=el.checked;else x[kind==='unit'?'unit':'linkId']=el.value||null;invalidate();});
 }
 async function load(files){
  if(busy)return;busy=true;invalidate();
  try{for(const file of files){if(filesCount>=5)throw Error('一度に5ファイルまで');const r=await parseFile(file);filesCount++;rows.push(...r.rows.map(x=>({...x,fileHash:r.fileHash,selected:x.status==='ready',unit:null,linkId:null})));const p=document.createElement('p');p.textContent=r.sheets.map(s=>s.name+' ヘッダー行:'+s.headers.join(',')+' 候補:'+s.rows).join(' / ');d.querySelector('[data-sheets]').append(p);}
   const seen=new Map();for(const x of rows){if(x.status!=='ready')continue;const k=externalKey(x.source);if(seen.has(k)){for(const y of [x,seen.get(k)]){y.status='error';y.message='複数シート・ファイルの外部ID重複';y.selected=false;}}else seen.set(k,x);}
   status(rows.length+'候補。要確認・エラーは保留します');
  }catch(x){status(x.message);}finally{draw();busy=false;}
 }
 d.querySelector('input[type=file]').onchange=ev=>load(ev.target.files);
 const drop=d.querySelector('[data-drop]');drop.ondragover=ev=>ev.preventDefault();drop.ondrop=ev=>{ev.preventDefault();load(ev.dataTransfer.files);};
 d.querySelector('[data-correction]').onchange=invalidate;
 d.querySelector('[data-preview]').onclick=async()=>{
  if(busy)return;busy=true;invalidate();
  try{const selected=rows.filter(x=>x.selected&&x.status==='ready');if(!selected.length)throw Error('登録対象を選択してください');
   for(let i=0;i<selected.length;i+=5){const group=selected.slice(i,i+5),payload={rows:group.map(x=>({source:x.source,unit:x.unit,linkId:x.linkId})),fileHash:group.every(x=>x.fileHash===group[0].fileHash)?group[0].fileHash:await sha(new TextEncoder().encode(group.map(x=>x.fileHash).join(':'))),correction:d.querySelector('[data-correction]').checked},preview=await rt.client.call(api('catalog-preview'),payload);
    group.forEach((x,j)=>{d.querySelector('[data-result="'+rows.indexOf(x)+'"]').textContent=names[preview.rows[j].status]+' '+preview.rows[j].message+' / 名称 '+(preview.rows[j].before?.name??'新規')+' → '+x.source.name+' / 価格 '+(preview.rows[j].before?.price??'未登録')+' → '+x.source.price;});plans.push({group,payload,preview});
   }
   const okay=plans.every(p=>p.preview.rows.every(x=>['new','update','unchanged'].includes(x.status)));d.querySelector('[data-save]').disabled=!okay;
   status(okay?'差分確認後に登録してください。独自チェック・既存日報は保持します':'要確認の管理単位・紐付けを選ぶか対象から外し、再プレビューしてください');
  }catch(x){status(x.message);}finally{busy=false;}
 };
 d.querySelector('[data-save]').onclick=async()=>{
  if(busy||!plans.length)return;busy=true;d.querySelector('[data-save]').disabled=true;
  try{while(plans.length){const p=plans[0];if(!pending){const next=await rt.client.call(api('catalog-preview'),p.payload);if(JSON.stringify(next.rows)!==JSON.stringify(p.preview.rows))throw Error('差分が変わりました。再プレビューしてください');pending={...p.payload,token:next.token,requestId:crypto.randomUUID()};}
    await rt.client.call(api('catalog-apply'),pending);pending=null;plans.shift();for(const x of p.group){x.selected=false;x.status='unchanged';x.message='保存済み';}
   }await refresh();draw();status('取込完了。管理対象は商品編集で設定してください');
  }catch(x){if(x.status===409||/再プレビュー/.test(x.message)){invalidate();status('競合しました。保存済み部分は保持。もう一度プレビューして差分を確認してください');}else{status('保存できません：'+x.message+'。保存済み部分は保持。通信復帰後に同じボタンで再試行できます');d.querySelector('[data-save]').disabled=false;}}finally{busy=false;}
 };
 d.querySelector('[data-history]').onclick=async()=>{try{const rr=await rt.client.call(api('catalog-history'));status(rr.map(x=>new Date(x.created_at).toLocaleString('ja-JP')+' 新規'+x.new_count+' 更新'+x.updated_count+' 変更なし'+x.unchanged_count).join(' / ')||'取込履歴はありません');}catch(x){status(x.message);}};
 const close=()=>{if(busy){status('処理中です');return;}if(rows.some(x=>x.selected)&&!confirm('未登録プレビューを閉じますか？ 原本は変更されません。'))return;d.close();};
 d.querySelector('[data-close]').onclick=close;d.oncancel=ev=>{ev.preventDefault();close();};d.onclose=()=>d.remove();d.showModal();
}
