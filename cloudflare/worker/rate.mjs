export async function rateGuard(req,env,userId=null){
 const path=new URL(req.url).pathname;const session=path==='/api/session',binding=userId?env.API_RATE_LIMITER:env.EDGE_RATE_LIMITER;if(!binding)throw Object.assign(Error('API保護設定が未完了です'),{status:503});
 const key=userId?'torishu-manager-v11:user:'+userId:'torishu-manager-v11:edge:'+(req.headers.get('CF-Connecting-IP')||'unknown');const result=await binding.limit({key,delta:session?10:1});if(!result.success)throw Object.assign(Error('操作が集中しています。少し待って再実行してください'),{status:429});
}
