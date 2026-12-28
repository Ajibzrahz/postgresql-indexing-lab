-- user with 10 tickets
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM tickets
WHERE user_id = 'ff25e139-86de-4166-8810-f05f3475200b'
  AND category = 'plumbing'
ORDER BY created_at DESC
LIMIT 20;

-- user with 100 tickets
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM tickets
WHERE user_id = 'a7c1297c-90a4-4a81-937e-c5a802f686e4'
  AND category = 'plumbing'
ORDER BY created_at DESC
LIMIT 20;

-- user with 1,000 tickets
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM tickets
WHERE user_id = 'ef25e139-86de-4166-8810-f05f3475200b'
  AND category = 'plumbing'
ORDER BY created_at DESC
LIMIT 20;

-- user with 10,000 tickets
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM tickets
WHERE user_id = 'bf25e139-86de-4166-8810-f05f3475200b'
  AND category = 'plumbing'
ORDER BY created_at DESC
LIMIT 20;
