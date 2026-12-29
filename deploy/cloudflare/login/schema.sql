-- Player accounts (functions/api/[[path]].js). Nothing but Google's account number, a first name and the game's save.
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  google TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created INTEGER NOT NULL,
  save TEXT,
  saved INTEGER NOT NULL DEFAULT 0
);
-- token is the SHA-256 of the cookie, so a copy of this table signs nobody in
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_player ON sessions(player);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);
