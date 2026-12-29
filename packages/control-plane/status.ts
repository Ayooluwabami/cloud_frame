import {overdueSeconds} from './data.js';
import type {DB} from './database.js';
import {NODE,flavour} from '../contracts/schemas.js';

export async function status(db:DB){
 const {rows:[snapshot]}=await db.query(`
  WITH active AS (
   SELECT *, attempts>=5 AND (state='reconciling' OR
    (state='running' AND lease_until<now())) AS spent
   FROM operations WHERE state IN ('queued','running','reconciling')
  )
  SELECT
   (SELECT coalesce(json_agg(json_build_object(
     'operationId',a.id,'projectId',a.project_id,'resourceId',a.resource_id,
     'action',a.action,'state',a.state,'attempts',a.attempts,
     'ageSeconds',greatest(0,floor(extract(epoch FROM now()-a.created_at))),
     'reason',CASE WHEN a.spent THEN 'exhausted' WHEN a.state='queued' THEN 'delayed'
       WHEN a.lease_until<now() THEN 'retry_due' ELSE 'retry_wait' END,
     'desired',r.desired_state,'observed',r.observed_state,
     'cpu',v.cpu,'memoryMiB',v.memory_mib
    ) ORDER BY a.spent DESC,a.created_at,a.id),'[]'::json)
    FROM (SELECT * FROM active WHERE state='reconciling'
      OR (state='running' AND lease_until<now())
      OR (state='queued' AND created_at<=now()-interval '30 seconds')
      ORDER BY spent DESC,created_at,id LIMIT 20) a
    JOIN resources r ON r.id=a.resource_id
    LEFT JOIN reservations v ON v.resource_id=a.resource_id) AS attention,
   (SELECT json_build_object(
     'stores',count(*),'scheduled',count(next_run),
     'overdue',count(*) FILTER(WHERE next_run<=now()-make_interval(secs=>$2)),
     'withoutCopy',count(*) FILTER(WHERE NOT EXISTS(SELECT 1 FROM store_backups b WHERE b.store_id=s.id))
    ) FROM data_stores s) AS backups,
   (SELECT floor(extract(epoch FROM now()-last_poll))::int FROM worker_poll) AS poll_seconds,
   count(*) FILTER (WHERE state='queued')::int AS queued,
   coalesce(floor(extract(epoch FROM now()-min(created_at) FILTER (WHERE state='queued'))),0)::int AS oldest_queue_seconds,
   count(*) FILTER (WHERE state='running')::int AS running,
   count(*) FILTER (WHERE state='reconciling')::int AS reconciling,
   count(*) FILTER (WHERE spent)::int AS exhausted,
   (SELECT json_build_object('enabled',n.enabled,
      'cpu',n.cpu_capacity-coalesce(sum(r.cpu),0),
      'memoryMiB',n.memory_capacity_mib-coalesce(sum(r.memory_mib),0),
      'diskMiB',n.disk_capacity_mib-coalesce(sum(r.disk_mib),0))
    FROM nodes n LEFT JOIN allocations r ON n.id=r.node_id
    WHERE n.id=$1 GROUP BY n.id) AS available
  FROM active`,[NODE,overdueSeconds]);
 const alerts:string[]=[];
 if(snapshot.poll_seconds===null || snapshot.poll_seconds>=10) alerts.push('No recent worker poll');
 if(snapshot.oldest_queue_seconds>=30) alerts.push('Queue delay');
 if(snapshot.exhausted) alerts.push('Reconciliation required');
 if(snapshot.backups.overdue)alerts.push('Overdue backup schedules: '+snapshot.backups.overdue);
 const free=snapshot.available;
 if(!free?.enabled) alerts.push('Simulation node unavailable');
 else if(free.cpu<flavour.cpu || free.memoryMiB<flavour.memoryMiB || free.diskMiB<flavour.diskMiB)
  alerts.push('Insufficient capacity for sim-tiny');
 return {mode:'simulation',...snapshot,alerts};
}
