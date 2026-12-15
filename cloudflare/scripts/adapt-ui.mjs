import fs from 'node:fs';
let a=fs.readFileSync('scripts/ui-base.txt','utf8').replaceAll('Supabaseの所属店舗へ保存します。','Cloudflare版の所属店舗へ保存します。');
a=a.replace("const clearRecovery=()=>{memoryDraft=null;};","const clearRecovery=()=>{memoryDraft=null;runtime.vault.clear().catch(err=>toast('入力退避を削除できません：'+err.message));};");
a=a.replace("await runtime.repo.commit(next);db=next;return true;","await runtime.repo.commit(next);try{db=await runtime.repo.load();}catch{db=next;runtime.repo.revision=-1;toast('保存済みですが最新情報を再取得できません。');}clearRecovery();return true;");
a=a.replace("function productModal(id){","let recoveryProductId=null;function productModal(id){recoveryProductId=id||null;");
a=a.replace("dirty=false;m.close();","dirty=false;clearRecovery();m.close();");
a=a.replace("else m.close();","else {clearRecovery();m.close();}");
const i=a.indexOf('window.torishuRefresh='),j=a.indexOf('window.torishuPendingBackup=',i);
a=a.slice(0,i)+`window.torishuIsDirty=()=>dirty;
window.torishuRefresh=async()=>{if(dirty&&!confirm('未保存入力を破棄して最新情報を取得しますか？'))return;const date=draft?.date;db=await runtime.repo.refresh();if(page==='report')draft=makeReport(date||today());dirty=false;clearRecovery();render();};
`+a.slice(j);
const end=a.lastIndexOf('render();');a=a.slice(0,end)+`render();
function capture(){if(!dirty)return;const forms=[...document.querySelectorAll('#reportForm,#settingsForm,#productForm')].map(f=>({id:f.id,values:[...f.elements].filter(x=>x.name&&x.type!=='file').map(x=>({name:x.name,type:x.type,value:x.value,checked:x.checked}))}));runtime.vault.save({page,draft:page==='report'?draft:null,productId:recoveryProductId,forms,revisions:structuredClone(runtime.repo.revisions),savedAt:Date.now()}).then(()=>{window.torishuRecoveryReady=true;}).catch(err=>toast('クラッシュ復旧用の保存に失敗しました：'+err.message));}
document.addEventListener('input',()=>queueMicrotask(capture));document.addEventListener('change',()=>queueMicrotask(capture));
const recovered=await runtime.vault.load().catch(()=>null);
if(recovered)confirmBox('未保存の入力を復元しますか','このユーザー・店舗の暗号化された退避データがあります。保存済みデータは変更しません。',()=>{page=recovered.page;if(recovered.revisions)runtime.repo.revisions=recovered.revisions;if(page==='report')draft=recovered.draft;render();if(recovered.forms.some(x=>x.id==='productForm'))productModal(recovered.productId);for(const f of recovered.forms){const form=document.getElementById(f.id);if(!form)continue;for(const value of f.values){for(const el of form.querySelectorAll('[name]'))if(el.name===value.name&&(el.type!=='checkbox'||el.value===value.value)){el.value=value.value;if(['checkbox','radio'].includes(el.type))el.checked=value.checked;}}}dirty=true;document.querySelector('#productForm input')?.dispatchEvent(new Event('input',{bubbles:true}));if(page==='report')live();toast('未保存入力を復元しました。内容を確認して保存してください');});
`;
fs.writeFileSync('public/app.js',a);
let entry=fs.readFileSync('public/entry.js','utf8');for(const id of ['backup','restore'])entry=entry.replaceAll('id="'+id+'"','id="cf'+id+'"').replaceAll("querySelector('#"+id+"')","querySelector('#cf"+id+"')");fs.writeFileSync('public/entry.js',entry);
