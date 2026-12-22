# --- !Ups

ALTER TABLE tasks ADD COLUMN kind TEXT NOT NULL DEFAULT 'task';
ALTER TABLE tasks ADD COLUMN canceled_at INTEGER;

# --- !Downs

ALTER TABLE tasks DROP COLUMN canceled_at;
ALTER TABLE tasks DROP COLUMN kind;
