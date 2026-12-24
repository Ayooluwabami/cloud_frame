import {config} from '../../packages/control-plane/config.js';
import {database} from '../../packages/control-plane/database.js';
import {SimulatedAdapter} from '../../packages/adapters/simulated.js';
import {Worker,startWorker} from './worker.js';
const db=database(config().url);const stop=startWorker(new Worker(db,new SimulatedAdapter(db)),()=>console.error('Worker database error.'));
console.log('Simulation worker started. No host commands are executed.');
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,async()=>{await stop();await db.end();});
