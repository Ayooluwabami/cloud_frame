CREATE TABLE applications (
 id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), node_id uuid NOT NULL REFERENCES nodes(id),
 name text NOT NULL, revision integer NOT NULL CHECK(revision>0),
 state text NOT NULL CHECK(state IN ('running','stopped')), container_id uuid NOT NULL UNIQUE,
 UNIQUE(project_id,name)
);
CREATE TABLE deployments (
 app_id uuid REFERENCES applications(id) ON DELETE CASCADE, revision integer NOT NULL,
 image text NOT NULL, environment jsonb NOT NULL CHECK(jsonb_typeof(environment)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(app_id,revision)
);
CREATE TABLE application_logs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, app_id uuid NOT NULL, revision integer NOT NULL,
 container_id uuid NOT NULL, message text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(app_id,revision) REFERENCES deployments(app_id,revision) ON DELETE CASCADE
);
CREATE INDEX recent_application_logs ON application_logs(app_id,id DESC);
CREATE OR REPLACE VIEW allocations AS
 SELECT project_id,node_id,cpu,memory_mib,0 AS disk_mib FROM reservations
 UNION ALL SELECT project_id,node_id,0,0,size_mib FROM volumes
 UNION ALL SELECT project_id,node_id,1,256,0 FROM applications WHERE state='running';
