CREATE TABLE IF NOT EXISTS biomes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  params TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS windows (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  timezone TEXT NOT NULL,
  bearing REAL NOT NULL DEFAULT 180,
  biome_id TEXT NOT NULL REFERENCES biomes(id),
  volume REAL NOT NULL DEFAULT 0.4 CHECK (volume BETWEEN 0 AND 1),
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS overrides (
  window_id TEXT PRIMARY KEY REFERENCES windows(id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  expires_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  window_id TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_window ON audit_events(window_id, created_at);

INSERT OR IGNORE INTO biomes (id, name, params) VALUES
 ('dunes','Dunas','{"composition":"dunes","tint":"#ffffff"}'),
 ('coast','Costa y acantilado','{"composition":"coast","tint":"#eef0ea"}'),
 ('porch','Porche y costa','{"composition":"porch","tint":"#ffffff"}');

INSERT OR IGNORE INTO windows (id, name, latitude, longitude, timezone, bearing, biome_id, volume)
VALUES ('sotano', 'Ventana del sótano', 40.4168, -3.7038, 'Europe/Madrid', 180, 'porch', 0.4);
