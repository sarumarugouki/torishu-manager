import fs from 'node:fs';import {build} from 'esbuild';
fs.mkdirSync('dist',{recursive:true});
for(const file of ['index.html','style.css','cloud.css','app.js','core.js','runtime.js','repository.js','drafts.js','polling.js','entry.js','logout.js','_headers'])fs.copyFileSync('public/'+file,'dist/'+file);
await build({entryPoints:['public/auth0-client.js'],outfile:'dist/auth0-bundle.js',bundle:true,format:'esm',platform:'browser',minify:true});
await build({entryPoints:['worker/index.mjs'],outfile:'build/production.mjs',bundle:true,format:'esm',platform:'neutral',conditions:['workerd','worker','browser'],packages:'bundle'});
if(/X-Local-Identity|local-fixture|verifyLocal/.test(fs.readFileSync('build/production.mjs','utf8')))throw Error('Test authentication leaked into production bundle');
console.log('Static Assets and production authentication guard built; no deployment performed');
