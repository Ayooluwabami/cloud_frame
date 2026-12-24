-- PostgreSQL 15+; forward-only initial migration. IDs supplied by the application.
CREATE TABLE actors (
 id uuid PRIMARY KEY, label text NOT NULL, active boolean NOT NULL DEFAULT true
);
CREATE TABLE projects (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES actors(id), name text NOT NULL,
 cpu_limit integer NOT NULL CHECK(cpu_limit>0), memory_limit_mib integer NOT NULL CHECK(memory_limit_mib>0),
 disk_limit_mib integer NOT NULL CHECK(disk_limit_mib>0), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE nodes (
 id uuid PRIMARY KEY, name text NOT NULL, mode text NOT NULL CHECK(mode='simulation'),
 cpu_capacity integer NOT NULL CHECK(cpu_capacity>0), memory_capacity_mib integer NOT NULL CHECK(memory_capacity_mib>0),
 disk_capacity_mib integer NOT NULL CHECK(disk_capacity_mib>0), enabled boolean NOT NULL DEFAULT true
);
CREATE TABLE resources (
 id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), node_id uuid NOT NULL REFERENCES nodes(id),
 name text NOT NULL, image_id text NOT NULL, flavour_id text NOT NULL,
 desired_state text NOT NULL CHECK(desired_state IN ('running','stopped','deleted')),
 observed_state text NOT NULL CHECK(observed_state IN ('absent','running','stopped','unknown','deleted')),
 generation bigint NOT NULL DEFAULT 0 CHECK(generation>=0), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,project_id)
);
CREATE TABLE volumes (
 id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), instance_id uuid,
 size_mib integer NOT NULL CHECK(size_mib>0), state text NOT NULL CHECK(state IN ('attached','retained')),
 FOREIGN KEY(instance_id,project_id) REFERENCES resources(id,project_id)
);
CREATE TABLE reservations (
 resource_id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), node_id uuid NOT NULL REFERENCES nodes(id),
 cpu integer NOT NULL CHECK(cpu>=0), memory_mib integer NOT NULL CHECK(memory_mib>=0), disk_mib integer NOT NULL CHECK(disk_mib>=0),
 FOREIGN KEY(resource_id,project_id) REFERENCES resources(id,project_id)
);
CREATE TABLE operations (
 id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), resource_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES actors(id), action text NOT NULL CHECK(action IN ('create','start','stop','restart','delete')),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','reconciling','succeeded','failed')),
 lease_owner uuid, lease_until timestamptz, attempts integer NOT NULL DEFAULT 0,
 generation bigint NOT NULL DEFAULT 0, error_code text,
 created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 FOREIGN KEY(resource_id,project_id) REFERENCES resources(id,project_id)
);
CREATE UNIQUE INDEX one_active_operation ON operations(resource_id) WHERE state IN ('queued','running','reconciling');
CREATE INDEX operation_claim ON operations(state,lease_until,created_at);
CREATE TABLE idempotency_keys (
 actor_id uuid NOT NULL REFERENCES actors(id), scope text NOT NULL, key text NOT NULL,
 request_hash text NOT NULL, response jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_id,scope,key)
);
CREATE TABLE audit_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid REFERENCES actors(id),
 project_id uuid REFERENCES projects(id), action text NOT NULL, target_id uuid NOT NULL,
 correlation_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
-- Test adapter state, never evidence that a real VM exists.
CREATE TABLE simulated_vms (
 resource_id uuid PRIMARY KEY REFERENCES resources(id), generation bigint NOT NULL,
 state text NOT NULL CHECK(state IN ('running','stopped','deleted')), command_action text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
