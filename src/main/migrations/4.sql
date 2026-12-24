# --- !Ups

ALTER TABLE tasks ADD COLUMN external_source TEXT;
ALTER TABLE tasks ADD COLUMN external_id TEXT;
ALTER TABLE tasks ADD COLUMN external_calendar TEXT;
ALTER TABLE tasks ADD COLUMN external_url TEXT;
CREATE UNIQUE INDEX tasks_external ON tasks(external_source, external_id) WHERE external_id IS NOT NULL;

# --- !Downs

DROP INDEX tasks_external;
ALTER TABLE tasks DROP COLUMN external_url;
ALTER TABLE tasks DROP COLUMN external_calendar;
ALTER TABLE tasks DROP COLUMN external_id;
ALTER TABLE tasks DROP COLUMN external_source;
