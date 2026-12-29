import {domains} from './routes.js';
import {reports} from './reports.js';
export const names=[...domains,...Object.keys(reports),'gateway','worker'];
export const stateful=[...domains.filter(n=>n!=='frontend'),'worker'];
export function checkName(name:string){
 if(!names.includes(name))throw Error('Unknown service');
 return name;
}
export const owner:Record<string,string>={
 identity:'actors account_keys project_access',memberships:'project_members',
 backend:'projects idempotency_keys schema_migrations',
 platform:'nodes infrastructure_hosts host_events host_modes',
 compute:'resources reservations operations',library:'launch_library',
 storage:'volumes',networking:'networks ip_leases',
 containers:'applications deployments application_logs',
 data:'data_stores store_entries store_backups',secrets:'project_secrets',
 academy:'academy_sessions academy_progress learning_paths learning_attempts',certificates:'course_certificates',
 worker:'simulated_vms worker_poll',audit:'audit_events',
 finops:'usage_samples allocations project_usage'
};
export const writes:Record<string,string>={
 backend:'projects',identity:'actors account_keys',memberships:'project_members',secrets:'project_secrets',library:'launch_library',
 platform:'host_events infrastructure_hosts host_modes',
 compute:'resources reservations operations volumes ip_leases',
 networking:'networks ip_leases volumes',finops:'projects',
 containers:owner.containers!,data:owner.data!,academy:owner.academy!+' course_certificates',
 worker:'simulated_vms worker_poll operations resources reservations volumes ip_leases academy_sessions store_backups data_stores'
};
// Shared read projections and the tables used by each command boundary.
const capacity='projects nodes host_modes allocations project_usage';
export const reads:Record<string,string>={
 product:'',backend:'projects',identity:'projects project_members',
 storage:'volumes',observability:'operations projects',audit:'audit_events',certificates:'course_certificates',
 memberships:'projects project_members',library:'resources volumes launch_library',secrets:'project_secrets',
 sre:'nodes allocations operations resources reservations worker_poll data_stores',
 recovery:'projects applications data_stores ip_leases launch_library networks project_usage resources volumes operations reservations',
 compute:capacity+' networks ip_leases volumes resources reservations launch_library operations',
 networking:capacity+' resources volumes networks ip_leases operations',
 containers:capacity+' applications deployments application_logs',
 platform:'nodes host_modes infrastructure_hosts host_events allocations academy_sessions audit_events',
 academy:'nodes host_modes course_certificates '+owner.academy,
 data:capacity+' '+owner.data,
 finops:capacity+' usage_samples',
 worker:capacity+' worker_poll simulated_vms operations resources reservations volumes ip_leases academy_sessions store_entries store_backups data_stores'
};
