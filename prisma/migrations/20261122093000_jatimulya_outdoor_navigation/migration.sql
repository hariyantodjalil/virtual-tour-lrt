-- Bring the released Outdoor plan to active Jatimulya floorplans without replacing calibrated artwork.
WITH eligible AS (
  SELECT f.id, f.data, l.id AS level_id
  FROM "station_floorplans" f
  JOIN "stations" s ON s.id = f."stationId"
  JOIN "virtual_tour_levels" l ON l."stationId" = s.id AND l.slug = 'outdoor'
  WHERE s.slug = 'jatimulya' AND f."isActive"
    AND jsonb_typeof(f.data->'floorPlans') = 'array'
    AND (l.minimap IS NULL OR l.minimap IN ('null'::jsonb, '{}'::jsonb))
), updated AS (
  SELECT e.id, COALESCE(jsonb_agg(
    CASE WHEN layer->>'sourceKey' ~ '^virtual-tour/floorplans/jatimulya/outdoor(-v[2-6])?[.]webp$'
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(e.data->'placedAssets', '[]'::jsonb)) AS asset
        WHERE asset->>'floorPlanId' = layer->>'id'
      )
      THEN layer || '{"sourceKey":"virtual-tour/floorplans/jatimulya/outdoor-v7.webp","url":"/virtual-tour/floorplans/jatimulya/outdoor-v7.webp"}'
      ELSE layer END ORDER BY ordinality
  ) FILTER (WHERE layer IS NOT NULL), '[]'::jsonb) ||
    CASE WHEN COALESCE(bool_or(lower(layer->>'name') IN ('outdoor', 'ground') OR layer->>'levelId' = e.level_id
        OR layer->>'sourceKey' ~ '^virtual-tour/floorplans/jatimulya/outdoor(-v[2-7])?[.]webp$'
        OR layer->>'id' = 'floor-jatimulya-outdoor-v7'), false)
      THEN '[]'::jsonb
      ELSE '[{"id":"floor-jatimulya-outdoor-v7","name":"Outdoor","sourceKey":"virtual-tour/floorplans/jatimulya/outdoor-v7.webp","url":"/virtual-tour/floorplans/jatimulya/outdoor-v7.webp","viewBox":"0 0 796 473","width":796,"height":473,"isActive":true}]'::jsonb
    END AS layers
  FROM eligible e
  LEFT JOIN LATERAL jsonb_array_elements(e.data->'floorPlans') WITH ORDINALITY AS items(layer, ordinality) ON true
  GROUP BY e.id
)
UPDATE "station_floorplans" f
SET data = jsonb_set(f.data, '{floorPlans}', updated.layers), "updatedAt" = CURRENT_TIMESTAMP
FROM updated
WHERE f.id = updated.id AND f.data->'floorPlans' IS DISTINCT FROM updated.layers;

-- Apply the reviewed CP1 exit route when the original pair of arrows is present.
UPDATE "virtual_tour_scenes" v
SET hotspots = (
  SELECT jsonb_agg(CASE
    WHEN h @> '{"type":"scene","yaw":-50,"sceneId":"check-point-3-area-luar","targetView":{"yaw":30,"pitch":0,"hfov":120}}' THEN
      h || '{"sceneId":"check-point-2-area-luar","targetView":{"yaw":11.3,"pitch":0,"hfov":120}}'
    ELSE h END ORDER BY ordinality)
  FROM jsonb_array_elements(v.hotspots) WITH ORDINALITY AS spots(h, ordinality)
  WHERE NOT h @> '{"type":"scene","yaw":130,"sceneId":"check-point-2-area-luar","targetView":{"yaw":11.3,"pitch":0,"hfov":120}}'
), "updatedAt" = CURRENT_TIMESTAMP
FROM "stations" s
WHERE v."stationId" = s.id AND s.slug = 'jatimulya' AND v."sceneId" = 'check-point-1-area-luar'
  AND v.hotspots @> '[
    {"type":"scene","yaw":-50,"sceneId":"check-point-3-area-luar","targetView":{"yaw":30,"pitch":0,"hfov":120}},
    {"type":"scene","yaw":130,"sceneId":"check-point-2-area-luar","targetView":{"yaw":11.3,"pitch":0,"hfov":120}}
  ]';
