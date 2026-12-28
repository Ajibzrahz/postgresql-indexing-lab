DROP INDEX IF EXISTS idx_tickets_user_composite;
DROP INDEX IF EXISTS idx_tickets_user_created_at;
DROP INDEX IF EXISTS idx_tickets_user_category;

CREATE INDEX IF NOT EXISTS idx_tickets_user_id
ON tickets (user_id);

VACUUM ANALYZE tickets;
