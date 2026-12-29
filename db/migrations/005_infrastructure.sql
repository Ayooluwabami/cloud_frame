CREATE TABLE networks (
 id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id),
 name text NOT NULL, subnet cidr NOT NULL CHECK(family(subnet)=4 AND masklen(subnet)=28),
 UNIQUE(id,project_id), UNIQUE(project_id,name), UNIQUE(project_id,subnet)
);
CREATE TABLE ip_leases (
 project_id uuid NOT NULL, network_id uuid NOT NULL, instance_id uuid PRIMARY KEY,
 slot integer NOT NULL CHECK(slot BETWEEN 2 AND 14),
 UNIQUE(network_id,slot),
 FOREIGN KEY(network_id,project_id) REFERENCES networks(id,project_id),
 FOREIGN KEY(instance_id,project_id) REFERENCES resources(id,project_id)
);
ALTER TABLE volumes ADD COLUMN name text NOT NULL DEFAULT 'System disk',
 ADD COLUMN boot boolean NOT NULL DEFAULT true,
 ADD COLUMN node_id uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000010' REFERENCES nodes(id),
 ADD CHECK ((state='attached')=(instance_id IS NOT NULL));
UPDATE volumes SET boot=false WHERE instance_id IS NULL;
-- One disk charge per volume, including retained disks and independent data disks.
CREATE VIEW allocations AS
 SELECT project_id,node_id,cpu,memory_mib,0 AS disk_mib FROM reservations
 UNION ALL SELECT project_id,node_id,0,0,size_mib FROM volumes;
CREATE OR REPLACE VIEW project_usage AS
 SELECT p.id AS project_id,p.cpu_limit,p.memory_limit_mib,p.disk_limit_mib,
 coalesce(sum(r.cpu),0)::int AS cpu,coalesce(sum(r.memory_mib),0)::int AS memory_mib,
 coalesce(sum(r.disk_mib),0)::int AS disk_mib
 FROM projects p LEFT JOIN allocations r ON r.project_id=p.id GROUP BY p.id;
