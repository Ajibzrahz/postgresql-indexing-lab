-- Experiment 2: baseline setup
DROP TABLE IF EXISTS tickets;
DROP TABLE IF EXISTS users;

-- Users table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL
);

-- Tickets table
CREATE TABLE tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Seed demo users
INSERT INTO users (id, name, email)
VALUES
    (
        'ff25e139-86de-4166-8810-f05f3475200b',
        'Demo User 1',
        'user1@example.com'
    ),
    (
        'a7c1297c-90a4-4a81-937e-c5a802f686e4',
        'Demo User 2',
        'user2@example.com'
    ),
    (
        'ef25e139-86de-4166-8810-f05f3475200b',
        'Demo User 3',
        'user3@example.com'
    ),
    (
        'bf25e139-86de-4166-8810-f05f3475200b',
        'Demo User 4',
        'user4@example.com'
    );



SELECT setseed(0.42);

-- Generate 10 tickets for Demo User 1
INSERT INTO tickets (user_id, category, status, created_at)
SELECT 
    'ff25e139-86de-4166-8810-f05f3475200b'::uuid,
    (ARRAY['plumbing', 'electrical', 'furniture', 'other'])
        [1 + floor(random() * 4)::int],
    'open',
    NOW() - (i * interval '1 minute')
FROM generate_series(1, 10) AS i;

SELECT setseed(0.42);

-- Generate 100 tickets for Demo User 2
INSERT INTO tickets (user_id, category, status, created_at)
SELECT
    'a7c1297c-90a4-4a81-937e-c5a802f686e4'::uuid,
    (ARRAY['plumbing', 'electrical', 'furniture', 'other'])
        [1 + floor(random() * 4)::int],
    'open',
    NOW() - (i * interval '1 minute')
FROM generate_series(1, 100) AS i;

SELECT setseed(0.42);

-- Generate 1,000 tickets for Demo User 3
INSERT INTO tickets (user_id, category, status, created_at)
SELECT
    'ef25e139-86de-4166-8810-f05f3475200b'::uuid,
    (ARRAY['plumbing', 'electrical', 'furniture', 'other'])
        [1 + floor(random() * 4)::int],
    'open',
    NOW() - (i * interval '1 minute')
FROM generate_series(1, 1000) AS i;

SELECT setseed(0.42);

-- Generate 50,000 tickets for Demo User 4
INSERT INTO tickets (user_id, category, status, created_at)
SELECT
    'bf25e139-86de-4166-8810-f05f3475200b'::uuid,
    (ARRAY['plumbing', 'electrical', 'furniture', 'other'])
        [1 + floor(random() * 4)::int],
    'open',
    NOW() - (i * interval '1 minute')
FROM generate_series(1, 50000) AS i;

-- Refresh query planner statistics
VACUUM ANALYZE tickets;