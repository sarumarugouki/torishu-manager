import {DatabaseSync} from 'node:sqlite';
export class LocalD1{
 constructor(file=':memory:'){this.db=new DatabaseSync(file);this.db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');}
 prepare(sql){const db=this.db;let args=[];const p={bind(...v){args=v;return p;},async all(){const q=db.prepare(sql);return {results:q.all(...args),success:true,meta:{changes:0}};},async first(){return db.prepare(sql).get(...args)||null;},async run(){const q=db.prepare(sql);if(q.columns().length){const rows=q.all(...args);return {results:rows,success:true,meta:{changes:Number(db.prepare('select changes() n').get().n)}};}const r=q.run(...args);return {results:[],success:true,meta:{changes:Number(r.changes)}};}};return p;}
 batch(statements){const run=async()=>{this.db.exec('BEGIN IMMEDIATE');try{const result=[];for(const p of statements)result.push(await p.run());this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}};const p=(this.pending||Promise.resolve()).catch(()=>{}).then(run);this.pending=p;return p;}
 async exec(sql){this.db.exec(sql);return {count:1};}
 close(){this.db.close();}
}
