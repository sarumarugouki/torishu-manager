import {createAuth0Client} from '@auth0/auth0-spa-js';
export const make=config=>createAuth0Client({domain:new URL(config.issuer).hostname,clientId:config.clientId,cacheLocation:'memory',useRefreshTokens:false,authorizationParams:{audience:config.audience,redirect_uri:location.origin}});
