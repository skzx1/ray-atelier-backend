ALTER TABLE users ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE species ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE stingrays ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE uploads ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE seller_schedule ADD COLUMN IF NOT EXISTS archived_at timestamptz;
CREATE OR REPLACE VIEW v_inventory AS SELECT species_id,status,count(*)::integer AS fish_count FROM stingrays WHERE archived_at IS NULL GROUP BY species_id,status;
