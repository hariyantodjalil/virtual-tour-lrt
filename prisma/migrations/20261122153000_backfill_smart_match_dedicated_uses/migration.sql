-- Backfill only the business use recorded by a dedicated space type.
UPDATE "commercial_spaces" AS space
SET "preferredUses" = CASE space.type
    WHEN 'ATM' THEN ARRAY['ATM']::text[]
    WHEN 'VENDING' THEN ARRAY['Vending Machine']::text[]
  END,
  "updatedAt" = CURRENT_TIMESTAMP
FROM "stations" AS station
WHERE station.id = space."stationId"
  AND station."isActive"
  AND space.status = 'TERSEDIA'
  AND space.type IN ('ATM', 'VENDING')
  AND cardinality(space."preferredUses") = 0;
