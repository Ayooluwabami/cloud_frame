import {database} from '../packages/control-plane/database.js';
import {config} from '../packages/control-plane/config.js';
import {status} from '../packages/control-plane/status.js';

const db=database(config().url);
try {
 const report=await status(db);
 console.log(JSON.stringify(report,null,2));
 if(report.alerts.length) process.exitCode=1;
} catch {
 console.error('Simulation status unavailable. Check PostgreSQL and run npm run db:migrate.');
 process.exitCode=2;
} finally {
 await db.end();
}
