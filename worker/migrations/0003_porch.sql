-- El porche frente a la costa pasa a ser el paisaje de la ventana del sótano.
INSERT INTO biomes (id, name, params) VALUES ('porch', 'Porche y costa', '{"composition":"porch","tint":"#ffffff"}')
 ON CONFLICT(id) DO UPDATE SET name = excluded.name, params = excluded.params;
UPDATE windows SET biome_id = 'porch' WHERE id = 'sotano';
