DROP INDEX IF EXISTS idx_tickets_user_id;
DROP INDEX IF EXISTS idx_tickets_user_created_at;
DROP INDEX IF EXISTS idx_tickets_user_category;

CREATE INDEX IF NOT EXISTS idx_tickets_user_composite
ON tickets (user_id, category, created_at DESC);

VACUUM ANALYZE tickets;