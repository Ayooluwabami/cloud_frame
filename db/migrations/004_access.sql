CREATE TABLE account_keys (
 actor_id uuid PRIMARY KEY REFERENCES actors(id),
 username text UNIQUE NOT NULL,
 digest text UNIQUE
);
CREATE TABLE project_members (
 project_id uuid REFERENCES projects(id),
 actor_id uuid REFERENCES account_keys(actor_id),
 role text NOT NULL CHECK(role IN ('viewer','editor')),
 PRIMARY KEY(project_id,actor_id)
);
CREATE VIEW project_access AS
 SELECT id AS project_id,owner_id AS actor_id,'owner'::text AS role FROM projects
 UNION ALL
 SELECT project_id,actor_id,role FROM project_members;
