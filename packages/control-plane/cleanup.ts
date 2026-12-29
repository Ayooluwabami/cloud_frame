import {transaction,type DB} from './database.js';
import {authorize,type Actor} from './service.js';

// Read through the same serialized snapshot as placement. Unsettled capacity stays held.
export async function cleanupPreview(db:DB,actor:Actor,projectId:string){
 return transaction(db,async c=>{
  await authorize(c,actor,projectId,'owner');
  const current=(await c.query(`SELECT cpu,memory_mib AS "memoryMiB",disk_mib AS "diskMiB"
    FROM project_usage WHERE project_id=$1`,[projectId])).rows[0];
  const instances=(await c.query(`SELECT r.name,r.id,r.observed_state AS state,
    coalesce(b.cpu,0) AS cpu,coalesce(b.memory_mib,0) AS memory,o.state AS operation
    FROM resources r LEFT JOIN reservations b ON b.resource_id=r.id
    LEFT JOIN operations o ON o.resource_id=r.id AND o.state IN ('queued','running','reconciling')
    WHERE r.project_id=$1 AND (r.observed_state<>'deleted' OR b.cpu>0 OR b.memory_mib>0 OR o.id IS NOT NULL)
    ORDER BY r.created_at,r.id`,[projectId])).rows;
  const held={cpu:0,memoryMiB:0};
  const workloads=instances.map(r=>{
   const uncertain=r.operation||!['running','stopped'].includes(r.state)||(r.state==='stopped'&&(r.cpu||r.memory));
   if(uncertain){held.cpu+=r.cpu;held.memoryMiB+=r.memory;}
   return {id:r.id,name:r.name,kind:'instance',state:r.operation??r.state,
    recommendation:uncertain?'review':r.state==='running'?'stop':'keep'};
  });
  const services=(await c.query(`SELECT id,name,'application' AS kind,state FROM applications WHERE project_id=$1
    UNION ALL SELECT id,name,kind,CASE WHEN active THEN 'running' ELSE 'stopped' END FROM data_stores
    WHERE project_id=$1 AND kind='database' ORDER BY kind,name,id`,[projectId])).rows;
  for(const row of services)workloads.push({...row,recommendation:row.state==='running'?'stop':'keep'});
  const volumes=(await c.query(`SELECT id,name,size_mib AS "sizeMiB",state,boot FROM volumes WHERE project_id=$1 ORDER BY size_mib DESC,id`,[projectId])).rows;
  const retained=(await c.query(`SELECT
    (SELECT count(*)::int FROM data_stores WHERE project_id=$1) AS stores,
    (SELECT count(*)::int FROM data_stores WHERE project_id=$1 AND schedule<>'off') AS schedules,
    (SELECT count(*)::int FROM store_backups b JOIN data_stores s ON b.store_id=s.id WHERE s.project_id=$1) AS backups,
    (SELECT count(*)::int FROM networks WHERE project_id=$1) AS networks,
    (SELECT count(*)::int FROM ip_leases WHERE project_id=$1) AS leases,
    (SELECT count(*)::int FROM launch_library WHERE project_id=$1) AS recipes,
    (SELECT count(*)::int FROM project_secrets WHERE project_id=$1) AS secrets`,[projectId])).rows[0];
  return {projectId,asOf:new Date().toISOString(),previewOnly:true,current,workloads,volumes,retained,
   released:{cpu:current.cpu-held.cpu,memoryMiB:current.memoryMiB-held.memoryMiB,diskMiB:0},
   remaining:{...held,diskMiB:current.diskMiB}};
 });
}
