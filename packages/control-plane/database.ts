import pg, {type PoolClient} from 'pg';
import {readFileSync} from 'node:fs';
import {OPERATOR, OTHER, NODE} from '../contracts/schemas.js';
export type DB = pg.Pool;
export function database(connectionString:string, schema?:string) {
 if(schema && !/^cf_test_[a-f0-9]+$/.test(schema)) throw new Error('Invalid test schema');
 return new pg.Pool({connectionString,max:8,...(schema?{options:`-c search_path=${schema}`}:{})});
}
export async function transaction<T>(db:DB, fn:(c:PoolClient)=>Promise<T>):Promise<T> {
 const c=await db.connect();
 try {await c.query('BEGIN');
 // Deliberately coarse lock for this single-node foundation; all writers take it first.
 await c.query('SELECT pg_advisory_xact_lock(718246)');
 const out=await fn(c);await c.query('COMMIT');return out;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
export async function migrate(db:DB) {
 await transaction(db,async c=>{
  await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  if(!(await c.query('SELECT version FROM schema_migrations WHERE version=1')).rowCount){
   await c.query(readFileSync(new URL('../../db/migrations/001_foundation.sql',import.meta.url),'utf8'));
   await c.query('INSERT INTO schema_migrations(version) VALUES(1)');
  }
  await c.query("INSERT INTO actors(id,label) VALUES($1,'Local operator'),($2,'Other local user') ON CONFLICT DO NOTHING",[OPERATOR,OTHER]);
  await c.query("INSERT INTO nodes(id,name,mode,cpu_capacity,memory_capacity_mib,disk_capacity_mib) VALUES($1,'Simulation fixture','simulation',4,4096,32768) ON CONFLICT DO NOTHING",[NODE]);
 });
}
