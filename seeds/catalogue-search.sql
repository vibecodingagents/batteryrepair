DELETE FROM catalogue_search;
INSERT INTO catalogue_search (kind, ref_id, is_demo, title, keywords)
SELECT 'model', m.id, m.is_demo, b.name || ' ' || m.name,
       c.name || ' ' || coalesce((SELECT group_concat(alias_normalized, ' ') FROM search_aliases a WHERE a.entity_type = 'model' AND a.entity_id = m.id), '')
  FROM vehicle_models m JOIN vehicle_brands b ON b.id = m.brand_id JOIN vehicle_categories c ON c.id = m.category_id
 WHERE m.publish_status = 'published' AND b.publish_status = 'published' AND c.publish_status = 'published';
INSERT INTO catalogue_search (kind, ref_id, is_demo, title, keywords)
SELECT 'product', p.id, p.is_demo, p.name,
       p.sku || ' ' || coalesce(p.oem_part_number, '') || ' ' || pc.name || ' ' || coalesce((SELECT group_concat(alias_normalized, ' ') FROM search_aliases a WHERE a.entity_type = 'product' AND a.entity_id = p.id), '')
  FROM products p JOIN product_categories pc ON pc.id = p.primary_category_id
 WHERE p.publish_status = 'published' AND pc.publish_status = 'published';
INSERT INTO catalogue_search (kind, ref_id, is_demo, title, keywords)
SELECT 'service', s.id, s.is_demo, s.name, s.summary
  FROM services s WHERE s.publish_status = 'published';
