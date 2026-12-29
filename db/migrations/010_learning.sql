CREATE TABLE learning_paths (
 actor_id uuid PRIMARY KEY REFERENCES actors(id),
 path text NOT NULL CHECK(path IN ('delivery','operations'))
);
CREATE TABLE learning_attempts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_id uuid NOT NULL REFERENCES actors(id),
 course text NOT NULL, kind text NOT NULL CHECK(kind IN ('quiz','assessment')),
 score integer NOT NULL, passed boolean NOT NULL,
 submitted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX learner_attempts ON learning_attempts(actor_id,course,kind);
CREATE TABLE course_certificates (
 id uuid PRIMARY KEY, actor_id uuid NOT NULL REFERENCES actors(id),
 course text NOT NULL, recipient text NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(actor_id,course)
);
