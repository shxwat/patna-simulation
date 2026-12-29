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
-- Feedback from the game. sender is a one-day hash that only limits how much one connection can write.
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created INTEGER NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  contact TEXT NOT NULL,
  info TEXT NOT NULL,
  sender TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS feedback_created ON feedback(created);
CREATE INDEX IF NOT EXISTS feedback_sender ON feedback(created) WHERE sender != '';
