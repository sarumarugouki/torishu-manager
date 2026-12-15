import {dispatch} from '../worker/api.mjs';import {verifyLocal} from './fixtures.mjs';
export default {async fetch(req,env){if(!['localhost','127.0.0.1','[::1]'].includes(new URL(req.url).hostname)||env.RUNTIME_MODE!=='local-test')return new Response('Local test authentication is unavailable',{status:403});return dispatch(req,env,{verify:verifyLocal,local:true});}};
