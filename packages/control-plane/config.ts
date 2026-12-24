import {existsSync} from 'node:fs';
export function config(){
 if(existsSync('.env'))process.loadEnvFile('.env');
 const url=process.env.DATABASE_URL;const operator=process.env.DEV_OPERATOR_TOKEN;const other=process.env.DEV_OTHER_TOKEN;
 if(!url || !operator || !other || operator.length<32 || other.length<32 || operator===other)throw new Error('Run npm run setup:local to create distinct development credentials.');
 const port=Number(process.env.PORT??4310);
 if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid PORT');
 return {url,operator,other,port};
}
