-- Observation only. These records never enter the scheduler's nodes table.
CREATE TABLE infrastructure_hosts (
 id uuid PRIMARY KEY,
 label text UNIQUE NOT NULL,
 assessment jsonb NOT NULL,
 fingerprint text UNIQUE,
 sample jsonb,
 received_at timestamptz
);
CREATE TABLE host_events (
 event_no bigserial PRIMARY KEY,
 host_id uuid NOT NULL REFERENCES infrastructure_hosts(id),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 kind text NOT NULL,
 sample_id uuid,
 UNIQUE(host_id,sample_id)
);
