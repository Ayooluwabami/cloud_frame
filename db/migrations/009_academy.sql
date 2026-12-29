CREATE TABLE academy_sessions (
 actor_id uuid PRIMARY KEY REFERENCES actors(id),
 id uuid NOT NULL UNIQUE,
 lab text NOT NULL,
 state jsonb NOT NULL,
 expires_at timestamptz NOT NULL
);
CREATE INDEX academy_expiry ON academy_sessions(expires_at);
CREATE TABLE academy_progress (
 actor_id uuid REFERENCES actors(id),
 lab text NOT NULL,
 completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(actor_id,lab)
);
