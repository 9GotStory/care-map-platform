-- Minimal local development seed data (idempotent).
INSERT INTO items (title)
SELECT 'Verify offline-first Base Template'
WHERE NOT EXISTS (SELECT 1 FROM items WHERE title = 'Verify offline-first Base Template');

INSERT INTO items (title)
SELECT 'Connect Staging and Production D1 databases'
WHERE NOT EXISTS (SELECT 1 FROM items WHERE title = 'Connect Staging and Production D1 databases');
