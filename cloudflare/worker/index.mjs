import {dispatch} from './api.mjs';import {verifyIdentity} from './identity.mjs';
export default {async fetch(request,env){return dispatch(request,env,{verify:verifyIdentity,local:false});}};
