-- Official marketplace source bundle pointers and idempotent free claims.
ALTER TABLE store_product_versions ADD COLUMN source_key TEXT;

INSERT OR IGNORE INTO users (id,email,display_name,status,created_at,updated_at)
VALUES ('artifex-owner-system',NULL,'ARTIFEX Official Publisher','active',unixepoch()*1000,unixepoch()*1000);

CREATE UNIQUE INDEX IF NOT EXISTS idx_entitlements_one_active_product
ON entitlements(user_id,product_id) WHERE status='active';
