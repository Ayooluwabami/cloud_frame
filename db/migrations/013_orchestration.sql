CREATE TABLE host_modes (
 id uuid PRIMARY KEY,
 mode text NOT NULL CHECK(mode IN ('active','draining','maintenance'))
);
ALTER TABLE host_events ADD COLUMN measurement jsonb;
CREATE INDEX host_history ON host_events(host_id,event_no DESC) WHERE measurement IS NOT NULL;
ALTER TABLE academy_sessions ADD COLUMN runtime text NOT NULL DEFAULT 'simulation' CHECK(runtime='simulation');
