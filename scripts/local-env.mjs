import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
if(existsSync('.env')){console.log('Existing .env preserved.');process.exit(0);}
const password=readFileSync('.local/db-password','utf8').trim();
writeFileSync('.env',`DATABASE_URL=postgresql://cloudframe:${encodeURIComponent(password)}@127.0.0.1:55439/cloudframe\nDEV_OPERATOR_TOKEN=${randomBytes(32).toString('hex')}\nDEV_OTHER_TOKEN=${randomBytes(32).toString('hex')}\nPORT=4310\n`,{mode:0o600,flag:'wx'});
console.log('Created private .env. Open it locally to copy DEV_OPERATOR_TOKEN into the console.');
