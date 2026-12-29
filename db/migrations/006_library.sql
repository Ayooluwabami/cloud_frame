CREATE TABLE launch_library (
 id uuid PRIMARY KEY,
 project_id uuid NOT NULL REFERENCES projects(id),
 kind text NOT NULL CHECK(kind IN ('image','template','snapshot')),
 name text NOT NULL,
 source_id uuid,
 image_id text NOT NULL,
 disks jsonb NOT NULL CHECK(jsonb_typeof(disks)='array'),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(source_id,project_id) REFERENCES resources(id,project_id),
 UNIQUE(project_id,kind,name)
);
ALTER TABLE resources ADD COLUMN launch_source text;
