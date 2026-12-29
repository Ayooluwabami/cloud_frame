// Read the local registry directly. No SSH, receiver, certificate operations or remote API.
import {config} from '../packages/control-plane/config.js';
import {database} from '../packages/control-plane/database.js';
import {uuidPattern} from '../packages/contracts/schemas.js';
const id=process.argv[2];
if(!id||!uuidPattern.test(id))throw Error('Supply a registered host UUID');
const db=database(config().url);
try{
 const result=await db.query(`
  SELECT h.label, h.fingerprint IS NOT NULL AS paired,
    count(e.sample_id)::int AS "offlineSamples",
    max(e.measurement->>'observedUtc') AS "lastOfflineUtc"
  FROM infrastructure_hosts h
  LEFT JOIN host_events e ON e.host_id=h.id AND e.kind='offline'
  WHERE h.id=$1 GROUP BY h.id,h.label,h.fingerprint`,[id]);
 if(!result.rowCount)throw Error('Host not registered');
 console.log(JSON.stringify({...result.rows[0],mode:'offline review',countsTowardLiveReadiness:false,
   livePairingAuthorized:false,schedulable:false},null,2));
}finally{await db.end();}
