let keySet;
export async function verifyIdentity(request,env){
 if(env.AUTH_PROVIDER!=='auth0'||!env.AUTH_ISSUER||!env.AUTH_AUDIENCE)throw Object.assign(Error('本番認証は未設定です'),{status:503});
 const url=new URL(env.AUTH_ISSUER);if(url.protocol!=='https:'||!url.hostname.endsWith('.auth0.com')||url.username||url.password||url.pathname!=='/')throw Object.assign(Error('認証設定が不正です'),{status:503});
 const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];if(!token)throw Object.assign(Error('認証が必要です'),{status:401});
 const {createRemoteJWKSet,jwtVerify}=await import('jose');keySet??=createRemoteJWKSet(new URL('.well-known/jwks.json',url));
 try{const {payload}=await jwtVerify(token,keySet,{issuer:env.AUTH_ISSUER,audience:env.AUTH_AUDIENCE,algorithms:['RS256'],clockTolerance:5,maxTokenAge:'10m'});if(typeof payload.sub!=='string')throw Error();return {issuer:payload.iss,subject:payload.sub};}catch{throw Object.assign(Error('認証情報が無効または期限切れです'),{status:401});}
}
