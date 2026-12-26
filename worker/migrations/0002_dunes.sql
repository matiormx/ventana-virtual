-- Sustituye los biomas del primer diseño por las composiciones de dunas y costa.
INSERT INTO biomes (id, name, params) VALUES
 ('dunes','Dunas','{"composition":"dunes","tint":"#ffffff"}')
 ON CONFLICT(id) DO UPDATE SET name = excluded.name, params = excluded.params;
INSERT INTO biomes (id, name, params) VALUES
 ('coast','Costa y acantilado','{"composition":"coast","tint":"#eef0ea"}')
 ON CONFLICT(id) DO UPDATE SET name = excluded.name, params = excluded.params;
UPDATE windows SET biome_id = 'dunes', updated_at = unixepoch() WHERE biome_id IN ('meadow','forest','alpine');
DELETE FROM biomes WHERE id IN ('meadow','forest','alpine');
