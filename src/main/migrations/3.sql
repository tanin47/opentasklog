# --- !Ups

CREATE TABLE meeting_series (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id),
  title TEXT NOT NULL,
  repeat_rule TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT,
  start_minute INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  generated_through TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

ALTER TABLE tasks ADD COLUMN occurrence_date TEXT;
CREATE UNIQUE INDEX tasks_meeting_occurrence ON tasks(series_id, occurrence_date) WHERE occurrence_date IS NOT NULL;

# --- !Downs

DROP INDEX tasks_meeting_occurrence;
ALTER TABLE tasks DROP COLUMN occurrence_date;
DROP TABLE meeting_series;
