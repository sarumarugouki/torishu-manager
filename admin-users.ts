// Deploy as Edge Function admin-users only in the NEW torishu-manager project.
// Environment: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, APP_ORIGIN.
// No dependency and no key is shipped to the browser.
const response=(body,status=200,origin='')=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'}});
Deno.serve(async(req)=>{
 const allowed=Deno.env.get('APP_ORIGIN')||'',origin=req.headers.get('Origin')||'';
 if(!allowed||origin!==allowed)return response({message:'Origin not allowed'},403);
 if(req.method==='OPTIONS')return response({},200,allowed);
 if(req.method!=='POST')return response({message:'POST required'},405,allowed);
 const url=Deno.env.get('SUPABASE_URL'),pub=Deno.env.get('SUPABASE_ANON_KEY'),secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 const auth=req.headers.get('Authorization')||'';
 try{
  const user=await fetch(url+'/auth/v1/user',{headers:{apikey:pub,Authorization:auth}});if(!user.ok)return response({message:'Unauthorized'},401,allowed);const uid=(await user.json()).id;
  const {storeId,email,role}=await req.json();if(!/^[0-9a-f-]{36}$/i.test(storeId)||typeof email!=='string'||!email.includes('@')||!['owner','manager','staff'].includes(role))return response({message:'Invalid request'},400,allowed);
  const membership=await fetch(url+'/rest/v1/store_members?select=role,active&store_id=eq.'+encodeURIComponent(storeId)+'&user_id=eq.'+encodeURIComponent(uid),{headers:{apikey:pub,Authorization:auth}});
  if(!membership.ok)return response({message:'Forbidden'},403,allowed);const rows=await membership.json();if(rows[0]?.role!=='owner'||rows[0]?.active!==true)return response({message:'Owner required'},403,allowed);
  const appUrl=Deno.env.get('APP_URL')||'';if(!appUrl||new URL(appUrl).origin!==allowed)return response({message:'APP_URL configuration required'},503,allowed);const invite=await fetch(url+'/auth/v1/invite?redirect_to='+encodeURIComponent(appUrl.replace(/\/$/,'')+'/invite.html'),{method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({email})});
  if(!invite.ok)return response({message:'招待処理を完了できません。管理画面から状態を確認してください'},409,allowed);const invited=await invite.json();const invitedId=invited.id||invited.user?.id;if(!invitedId)return response({message:'招待結果を確認してください'},502,allowed);
  const assigned=await fetch(url+'/rest/v1/rpc/set_store_member',{method:'POST',headers:{apikey:pub,Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify({p_store:storeId,p_user:invitedId,p_role:role,p_active:true,p_station:null,p_cost:false,p_labor:false,p_profit:false,p_expected:0})});
  if(!assigned.ok)return response({message:'招待先ユーザーは作成されましたが所属の登録が完了していません。管理者が確認するまでDBデータにはアクセスできません。'},409,allowed);
  return response({success:true},200,allowed);
 }catch{return response({message:'通信結果を確認できません。招待を繰り返す前にAuthユーザー一覧を確認してください'},503,allowed);}
});
