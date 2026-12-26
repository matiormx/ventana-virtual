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
 ('meadow','Pradera','{"ground":"#79c257","hill":"#5fae55","foliage":"#3f9b4f","trunk":"#8a5a3b","mountain":"#7f9fc4","treeType":"mixed","treeCount":140,"hillHeight":1,"water":false}'),
 ('forest','Bosque','{"ground":"#5b9e4a","hill":"#3f8348","foliage":"#2f7a48","trunk":"#6f4a32","mountain":"#6d8cb0","treeType":"pine","treeCount":320,"hillHeight":1.2,"water":false}'),
 ('alpine','Alta montaña','{"ground":"#8fb873","hill":"#739c70","foliage":"#2e6a55","trunk":"#6b4a38","mountain":"#8a97b8","treeType":"pine","treeCount":150,"hillHeight":1.7,"water":false}'),
 ('coast','Costa','{"ground":"#d9c98a","hill":"#8dbb5e","foliage":"#4fa35a","trunk":"#8d6241","mountain":"#88a8c8","treeType":"round","treeCount":70,"hillHeight":0.7,"water":true}');

INSERT OR IGNORE INTO windows (id, name, latitude, longitude, timezone, bearing, biome_id, volume)
VALUES ('sotano', 'Ventana del sótano', 40.4168, -3.7038, 'Europe/Madrid', 180, 'meadow', 0.4);
