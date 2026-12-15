export const logoutKey='torishu-cloudflare:logout-pending';
export async function finishPendingLogout(client,storage=localStorage){
 if(storage.getItem(logoutKey)!=='1')return;
 try{await client.call('logout',{});}catch(e){if(e.status!==401)throw Error('ログアウト処理が未完了です。通信復帰後に再読み込みしてください。');}
 storage.removeItem(logoutKey);
}
