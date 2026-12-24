import {spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync,chmodSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomBytes} from 'node:crypto';
const root=resolve('.local');mkdirSync(root,{recursive:true,mode:0o700});
const data=join(root,'postgres');const marker=join(root,'managed-postgres.json');const passwordFile=join(root,'db-password');
const candidates=[process.env.POSTGRES_BIN,'/opt/homebrew/opt/postgresql@15/bin','/usr/local/opt/postgresql@15/bin'].filter(Boolean);
const bin=candidates.find(p=>existsSync(join(p,'pg_ctl')));
if(!bin)throw new Error('PostgreSQL binaries not found. Set POSTGRES_BIN to an existing PostgreSQL 15+ bin directory; no system installation was attempted.');
function run(name,args,env={},optional=false){const r=spawnSync(join(bin,name),args,{encoding:'utf8',env:{...process.env,...env}});if(r.status!==0&&!optional)throw new Error(`${name} failed: ${r.stderr || r.stdout || r.error}`);return r;}
if(process.argv[2]==='stop'){
 if(!existsSync(marker))throw new Error('No managed database marker; refusing to stop another database.');
 run('pg_ctl',['-D',data,'-m','fast','-w','stop'],{},true);console.log('Project-local PostgreSQL stop requested.');process.exit(0);
}
if(!existsSync(passwordFile))writeFileSync(passwordFile,randomBytes(24).toString('hex'),{mode:0o600,flag:'wx'});
chmodSync(passwordFile,0o600);const password=readFileSync(passwordFile,'utf8').trim();
if(!existsSync(join(data,'PG_VERSION'))){
 if(existsSync(data))throw new Error('Unexpected existing database directory; inspect manually.');
 run('initdb',['-D',data,'-U','cloudframe','--auth=scram-sha-256',`--pwfile=${passwordFile}`,'--encoding=UTF8','--locale=C']);
 writeFileSync(marker,JSON.stringify({data,port:55439,bind:'127.0.0.1'},null,2),{mode:0o600,flag:'wx'});
}
if(!existsSync(marker))throw new Error('Database lacks ownership marker.');
if(run('pg_ctl',['-D',data,'status'],{},true).status!==0){
 run('pg_ctl',['-D',data,'-l',join(root,'postgres.log'),'-o',`-h 127.0.0.1 -p 55439 -k ${root}`,'-w','start']);
}
const args=['-h','127.0.0.1','-p','55439','-U','cloudframe','-d','postgres','-tAc',"SELECT 1 FROM pg_database WHERE datname='cloudframe'"];
const env={PGPASSWORD:password};
if(run('psql',args,env).stdout.trim()!=='1')run('createdb',['-h','127.0.0.1','-p','55439','-U','cloudframe','cloudframe'],env);
console.log('Project-local PostgreSQL ready at 127.0.0.1:55439.');
