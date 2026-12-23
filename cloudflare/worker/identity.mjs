import {createRemoteJWKSet} from 'jose/jwks/remote';
import {jwtVerify} from 'jose/jwt/verify';
import {decodeProtectedHeader} from 'jose/decode/protected_header';
import {importX509} from 'jose/key/import';
const keySets=new Map();let firebaseCertificates;
export async function verifyIdentity(request,env){
 if(env.AUTH_PROVIDER==='firebase')return verifyFirebase(request,env);
 if(env.AUTH_PROVIDER!=='auth0'||!env.AUTH_ISSUER||!env.AUTH_AUDIENCE)throw Object.assign(Error('本番認証は未設定です'),{status:503});
 const url=new URL(env.AUTH_ISSUER);if(url.protocol!=='https:'||!url.hostname.endsWith('.auth0.com')||url.username||url.password||url.pathname!=='/')throw Object.assign(Error('認証設定が不正です'),{status:503});
 const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];if(!token)throw Object.assign(Error('認証が必要です'),{status:401});
 if(!keySets.has(url.href))keySets.set(url.href,createRemoteJWKSet(new URL('.well-known/jwks.json',url)));const keySet=keySets.get(url.href);
 try{const {payload}=await jwtVerify(token,keySet,{issuer:env.AUTH_ISSUER,audience:env.AUTH_AUDIENCE,algorithms:['RS256'],clockTolerance:5,maxTokenAge:'10m'});if(typeof payload.sub!=='string')throw Error();return {issuer:payload.iss,subject:payload.sub};}catch{throw Object.assign(Error('認証情報が無効または期限切れです'),{status:401});}
}
async function verifyFirebase(request,env){
 const project=env.FIREBASE_PROJECT_ID;if(!/^[a-z][a-z0-9-]{4,62}$/.test(project||'')||!/^[-A-Za-z0-9_]{20,100}$/.test(env.FIREBASE_API_KEY||''))throw Object.assign(Error('Firebase設定が未完了です'),{status:503});
 const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];if(!token)throw Object.assign(Error('認証が必要です'),{status:401});
 try{const header=decodeProtectedHeader(token);if(header.alg!=='RS256'||typeof header.kid!=='string')throw Error();
 if(!firebaseCertificates||firebaseCertificates.expires<Date.now()){const r=await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');if(!r.ok)throw Error();firebaseCertificates={values:await r.json(),expires:Date.now()+300000};}
 const cert=firebaseCertificates.values[header.kid];if(typeof cert!=='string')throw Error();const key=await importX509(cert,'RS256');const issuer='https://securetoken.google.com/'+project;const {payload}=await jwtVerify(token,key,{issuer,audience:project,algorithms:['RS256'],clockTolerance:5,maxTokenAge:'10m'});
 if(typeof payload.sub!=='string'||!payload.sub.length||payload.sub.length>128||typeof payload.auth_time!=='number'||payload.auth_time>Date.now()/1000+5||Date.now()/1000-payload.auth_time>600)throw Error();
 // Signature checks alone do not detect a disabled/deleted/revoked Firebase account.
 // Query only at session exchange; never persist this response or the Firebase token.
 const lookup=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(env.FIREBASE_API_KEY),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(8000)});
 if(!lookup.ok)throw Error();const accounts=await lookup.json(),account=accounts.users?.[0];
 if(accounts.users?.length!==1||account?.localId!==payload.sub||account.disabled===true)throw Error();
 const validSince=Number(account.validSince??0);if(!Number.isFinite(validSince)||validSince>payload.auth_time)throw Error();
 return {issuer,subject:payload.sub};
 }catch{throw Object.assign(Error('認証情報が無効、期限切れ、または検証サービスに接続できません'),{status:401});}
}
