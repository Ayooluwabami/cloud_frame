CREATE TABLE usage_samples (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 project_id uuid NOT NULL REFERENCES projects(id),
 reason text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 cpu integer NOT NULL, memory_mib integer NOT NULL, disk_mib integer NOT NULL,
 cpu_limit integer NOT NULL, memory_limit_mib integer NOT NULL, disk_limit_mib integer NOT NULL
);
CREATE INDEX usage_recent ON usage_samples(project_id,id DESC);
CREATE VIEW project_usage AS
 SELECT p.id AS project_id,p.cpu_limit,p.memory_limit_mib,p.disk_limit_mib,
 coalesce(sum(r.cpu),0)::int AS cpu,coalesce(sum(r.memory_mib),0)::int AS memory_mib,
 coalesce(sum(r.disk_mib),0)::int AS disk_mib
 FROM projects p LEFT JOIN reservations r ON r.project_id=p.id GROUP BY p.id;
INSERT INTO usage_samples(project_id,reason,cpu,memory_mib,disk_mib,cpu_limit,memory_limit_mib,disk_limit_mib)
 SELECT project_id,'baseline',cpu,memory_mib,disk_mib,cpu_limit,memory_limit_mib,disk_limit_mib FROM project_usage;
