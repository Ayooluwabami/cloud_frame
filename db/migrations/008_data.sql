CREATE TABLE data_stores (
 id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), node_id uuid NOT NULL REFERENCES nodes(id),
 name text NOT NULL, kind text NOT NULL CHECK(kind IN ('database','bucket')),
 active boolean NOT NULL DEFAULT true, schedule text NOT NULL DEFAULT 'off' CHECK(schedule IN ('off','hourly','daily')),
 next_run timestamptz, UNIQUE(project_id,kind,name),
 CHECK((schedule='off')=(next_run IS NULL)), CHECK(kind='database' OR active)
);
CREATE INDEX due_stores ON data_stores(next_run) WHERE next_run IS NOT NULL;
CREATE TABLE store_entries (
 store_id uuid REFERENCES data_stores(id) ON DELETE CASCADE, name text NOT NULL, value text NOT NULL,
 PRIMARY KEY(store_id,name)
);
CREATE TABLE store_backups (
 id uuid PRIMARY KEY, store_id uuid NOT NULL REFERENCES data_stores(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), scheduled boolean NOT NULL, contents jsonb NOT NULL
);
CREATE INDEX store_history ON store_backups(store_id,created_at DESC);
CREATE TABLE project_secrets (
 id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), name text NOT NULL,
 version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(),
 nonce bytea NOT NULL, ciphertext bytea NOT NULL, UNIQUE(project_id,name)
);
CREATE OR REPLACE VIEW allocations AS
 SELECT project_id,node_id,cpu,memory_mib,0 AS disk_mib FROM reservations
 UNION ALL SELECT project_id,node_id,0,0,size_mib FROM volumes
 UNION ALL SELECT project_id,node_id,1,256,0 FROM applications WHERE state='running'
 UNION ALL SELECT project_id,node_id,
  CASE WHEN kind='database' AND active THEN 1 ELSE 0 END,
  CASE WHEN kind='database' AND active THEN 256 ELSE 0 END,8 FROM data_stores;
