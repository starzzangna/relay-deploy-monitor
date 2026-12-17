CREATE TABLE demo_sessions (
  id TEXT PRIMARY KEY,
  started INTEGER NOT NULL,
  touched INTEGER NOT NULL,
  commands TEXT NOT NULL DEFAULT '[]'
);
--> statement-breakpoint
CREATE INDEX demo_expiry ON demo_sessions(touched);
