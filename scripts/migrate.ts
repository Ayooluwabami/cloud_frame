import {config} from '../packages/control-plane/config.js';
import {database,migrate} from '../packages/control-plane/database.js';
const db=database(config().url);try{await migrate(db);console.log('Migration 001 applied or already present. Synthetic fixtures available.');}finally{await db.end();}
