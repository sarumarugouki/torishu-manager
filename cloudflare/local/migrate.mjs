import fs from 'node:fs';
export async function migrateLocal(db){
 const existing=!!db.db.prepare("SELECT name FROM sqlite_master WHERE name='stores'").get();
 const tracked=!!db.db.prepare("SELECT name FROM sqlite_master WHERE name='_local_schema_migrations'").get();
 db.db.exec('CREATE TABLE IF NOT EXISTS _local_schema_migrations(name TEXT PRIMARY KEY)');
 if(existing&&!tracked){db.db.prepare('INSERT INTO _local_schema_migrations VALUES(?)').run('0001_foundation.sql');if(db.db.prepare("SELECT name FROM sqlite_master WHERE name='change_events'").get())db.db.prepare('INSERT INTO _local_schema_migrations VALUES(?)').run('0002_delta_feed.sql');}
 for(const file of fs.readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort()){if(db.db.prepare('SELECT name FROM _local_schema_migrations WHERE name=?').get(file))continue;db.db.exec('BEGIN IMMEDIATE');try{await db.exec(fs.readFileSync('migrations/'+file,'utf8'));db.db.prepare('INSERT INTO _local_schema_migrations VALUES(?)').run(file);db.db.exec('COMMIT');}catch(e){db.db.exec('ROLLBACK');throw e;}}
 return !existing;
}
