import {randomBytes} from 'node:crypto';
import {database,migrate,type DB} from '../../packages/control-plane/database.js';
import {owner,stateful,writes,reads} from './registry.js';

export function namespace(){return 'cf_test_'+randomBytes(8).toString('hex');}
function validate(prefix:string){
 if(!/^cf_test_[a-f0-9]{16}$/.test(prefix))throw Error('Expected a fresh simulation namespace');
}
export async function prepare(admin:DB,url:string,prefix:string){
 validate(prefix);
 const target=new URL(url);
 if(!['127.0.0.1','localhost','[::1]'].includes(target.hostname)||target.search)throw Error('Local database only');
 await admin.query('CREATE SCHEMA '+prefix);
 const db=database(url,prefix);
 const credentials:Record<string,string>={};
 try{
  await migrate(db);
  const c=await db.connect();
  try{
   await c.query('BEGIN');
   const schemas=stateful.map(n=>prefix+'_'+n);
   for(const n of stateful){
    const s=prefix+'_'+n,login=s+'_app';
    const password=randomBytes(32).toString('hex');
    await c.query("CREATE ROLE "+s+" NOLOGIN; CREATE SCHEMA "+s+" AUTHORIZATION "+s+
     "; CREATE ROLE "+login+" LOGIN PASSWORD '"+password+"' CONNECTION LIMIT 4");
    const u=new URL(url);u.username=login;u.password=password;
    u.searchParams.set('options','-c search_path='+schemas.join(','));
    credentials[n]=u.href;
   }
   for(const [n,tables] of Object.entries(owner)){
    const s=prefix+'_'+n;
    for(const table of tables.split(' ')){
     const kind=['project_access','allocations','project_usage'].includes(table)?'VIEW':'TABLE';
     await c.query('ALTER '+kind+' '+prefix+'.'+table+' SET SCHEMA '+s+'; ALTER '+kind+' '+s+'.'+table+' OWNER TO '+s);
    }
   }
   const obs=prefix+'_observability';
   await c.query(`
    CREATE TABLE ${obs}.outbox(id bigint PRIMARY KEY,action text NOT NULL, created_at timestamptz DEFAULT now());
    CREATE TABLE ${obs}.inbox(id bigint PRIMARY KEY,action text NOT NULL, received_at timestamptz DEFAULT now());
    ALTER TABLE ${obs}.outbox OWNER TO ${obs};
    ALTER TABLE ${obs}.inbox OWNER TO ${obs};
    CREATE FUNCTION ${obs}.publish() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
    BEGIN INSERT INTO ${obs}.outbox VALUES(NEW.id,NEW.action); RETURN NEW; END $$;
    ALTER FUNCTION ${obs}.publish() OWNER TO ${obs};
    REVOKE ALL ON FUNCTION ${obs}.publish() FROM PUBLIC;
    CREATE TRIGGER publish AFTER INSERT ON ${prefix}_audit.audit_events FOR EACH ROW EXECUTE FUNCTION ${obs}.publish();
   `);
   await c.query('SET LOCAL search_path='+schemas.join(','));
   await c.query('GRANT USAGE ON SCHEMA '+schemas.join(',')+' TO '+prefix+'_identity,'+prefix+'_finops');
   await c.query('GRANT SELECT ON projects,project_members TO '+prefix+'_identity');
   await c.query('GRANT SELECT ON projects,reservations,volumes,applications,data_stores TO '+prefix+'_finops');
   await c.query('GRANT SELECT(expires_at) ON academy_sessions TO '+prefix+'_finops_app');
   await c.query('GRANT SELECT(project_id,id,name,version,updated_at) ON project_secrets TO '+prefix+'_data_app');
   await c.query('GRANT SELECT(project_id) ON project_secrets TO '+prefix+'_recovery_app');
   await c.query('GRANT SELECT(store_id) ON store_backups TO '+prefix+'_recovery_app,'+prefix+'_sre_app');
   for(const n of stateful){
    const role=prefix+'_'+n+'_app';
    await c.query('GRANT USAGE ON SCHEMA '+schemas.join(',')+' TO '+role);
    const read=['actors',...reads[n]!.split(' ').filter(Boolean)];
    if(n!=='worker')read.push('account_keys','project_access');
    if(writes[n]&&n!=='worker')read.push('idempotency_keys','operations');
    await c.query('GRANT SELECT ON '+[...new Set(read)].join(',')+' TO '+role);
    if(writes[n]){
     await c.query('GRANT INSERT,UPDATE,DELETE ON '+writes[n].replaceAll(' ',',')+' TO '+role);
     await c.query('GRANT INSERT ON audit_events,usage_samples,idempotency_keys TO '+role);
    }
    if(n==='observability')await c.query('GRANT SELECT,DELETE,UPDATE ON outbox TO '+role+'; GRANT SELECT,INSERT ON inbox TO '+role);
   }
   await c.query('COMMIT');
   return credentials;
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }finally{await db.end();}
}
// Only disposable test namespaces supplied by the fixture are removed.
export async function discardFixture(admin:DB,prefix:string){
 validate(prefix);
 for(const n of stateful)await admin.query('DROP SCHEMA IF EXISTS '+prefix+'_'+n+' CASCADE');
 await admin.query('DROP SCHEMA IF EXISTS '+prefix+' CASCADE');
 for(const n of stateful)await admin.query('DROP ROLE IF EXISTS '+prefix+'_'+n+'_app,'+prefix+'_'+n);
}
export async function drainEvents(db:DB){
 return (await db.query(`WITH batch AS (
   SELECT id FROM outbox ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED
  ), delivered AS (
   DELETE FROM outbox USING batch WHERE outbox.id=batch.id RETURNING outbox.id,outbox.action
  ) INSERT INTO inbox(id,action) SELECT id,action FROM delivered ON CONFLICT(id) DO NOTHING`)).rowCount;
}
