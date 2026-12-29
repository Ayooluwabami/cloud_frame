CREATE TABLE worker_poll (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 last_poll timestamptz NOT NULL
);
