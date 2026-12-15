// CLI must be installed from the official Supabase release. No DB connection here.
import {spawnSync} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';
const cli=process.env.SUPABASE_CLI||'supabase';
for(const args of [['migration','new','--help'],['migration','new','torishu_v11_foundation']]){const r=spawnSync(cli,args,{encoding:'utf8',stdio:'inherit'});if(r.error||r.status!==0)throw Error('Supabase CLIの導入と --help を確認してください。DB変更は行っていません。');}
const dir='supabase/migrations',file=fs.readdirSync(dir).filter(n=>n.endsWith('_torishu_v11_foundation.sql')).sort().at(-1);if(!file)throw Error('生成された移行ファイルがありません');fs.copyFileSync('db/foundation.sql',path.join(dir,file));console.log('Migration prepared: '+path.join(dir,file));
