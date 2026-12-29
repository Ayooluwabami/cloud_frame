import pg, {type PoolClient} from 'pg';
import {createHash} from 'node:crypto';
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
// Append in version order. The original release recorded only version 1.
const migrations = [
 {file:'001_foundation.sql', checksum:'e9ee139c10832dc90935cf689711379f478a27ea339095d98985c8026edff1ae'},
 {file:'002_worker_poll.sql', checksum:'a36e86caf8a68604f6e2b4667dc4f3e1d799557bde0dc8375c429fc69bd59852'},
 {file:'003_usage.sql',checksum:'3cd2794d734f3ce046799f221f41e318ae82d1dd1df86c5f12bc3a3a7a869714'},
 {file:'004_access.sql',checksum:'59305a537bb2b8bc5429048c1c76acf23e6be4b228d40fafb0df1ca7cb5aede0'},
 {file:'005_infrastructure.sql',checksum:'83de01b457fa62952667a8c95c07ce037fb9a3d86e40c79914080847c423fe84'},
 {file:'006_library.sql',checksum:'059c2d7090c18c59dcb747a8176037b80c9587a8e19e09d63350adbfb1fb0775'},
 {file:'007_applications.sql',checksum:'ee58dbcc179fdfc590b06483d87ea244eb577f953e2b67b0652d3cc7bf738a00'},
 {file:'008_data.sql',checksum:'2cbc591bacf7ddd02d6424e916e68693dfbb0bf5a405f1c177f8ffcf3605207e'},
 {file:'009_academy.sql',checksum:'0b337bbcd6d25908548fadfd55ff9b71b7e4ececdfc56f6afbf30fe143d7cfcf'},
 {file:'010_learning.sql',checksum:'bfce5afeca9240fefab00a0520360ef6c10e3825d9e6bee8b946feae7087c743'},
 {file:'011_academy_paths.sql',checksum:'6a7e6d136317079d9d5676bf5cb4f3910e88d9e1cdbcb4d7c22c2fb3eec3060e'},
 {file:'012_hosts.sql',checksum:'30891a68474edd0bc1f6bff2b44d1589e9da015e7e2222951fbcc76321419d8b'},
 {file:'013_orchestration.sql',checksum:'31c110cd4a1c57292936507c27e52c7b744aa54da5d11f4549b3933fd04c44dc'}
];
export async function migrate(db:DB) {
 const scripts=migrations.map(({file,checksum})=>{
  const sql=readFileSync(new URL('../../db/migrations/'+file,import.meta.url),'utf8');
  if(createHash('sha256').update(sql).digest('hex')!==checksum)
   throw new Error('Migration file checksum mismatch: '+file);
  return {sql,checksum};
 });
 await transaction(db,async c=>{
  await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now(), checksum text NOT NULL)');
  const legacy=!(await c.query("SELECT 1 FROM pg_attribute WHERE attrelid='schema_migrations'::regclass AND attname='checksum' AND NOT attisdropped")).rowCount;
  const history=await c.query('SELECT * FROM schema_migrations ORDER BY version');
  if(legacy){
   if(history.rows.length!==1 || history.rows[0].version!==1)
    throw new Error('Unsupported legacy migration history');
   await c.query('ALTER TABLE schema_migrations ADD COLUMN checksum text');
   await c.query('UPDATE schema_migrations SET checksum=$1 WHERE version=1',[scripts[0]!.checksum]);
   await c.query('ALTER TABLE schema_migrations ALTER COLUMN checksum SET NOT NULL');
  }else{
   for(const [index,row] of history.rows.entries()){
    if(row.version!==index+1 || !scripts[index] || row.checksum!==scripts[index].checksum)
     throw new Error('Migration history mismatch at version '+row.version);
   }
  }
  for(const [index,script] of scripts.entries()){
   if(index<history.rows.length)continue;
   await c.query(script.sql);
   await c.query('INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)',[index+1,script.checksum]);
  }
  await c.query("INSERT INTO actors(id,label) VALUES($1,'Local operator'),($2,'Other local user') ON CONFLICT DO NOTHING",[OPERATOR,OTHER]);
  await c.query("INSERT INTO nodes(id,name,mode,cpu_capacity,memory_capacity_mib,disk_capacity_mib) VALUES($1,'Simulation fixture','simulation',4,4096,32768) ON CONFLICT DO NOTHING",[NODE]);
 });
}
