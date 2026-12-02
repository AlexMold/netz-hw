// Env bootstrap: src/db.ts throws at import time without DATABASE_URL.
// Placeholders only — unit tests mock the pool; no real connection is made.
// JWT_SECRET must be >= 32 chars (HS256 key-strength guard in auth.ts).
process.env.DATABASE_URL = "postgres://placeholder/test";
process.env.JWT_SECRET = "test-secret-placeholder-32-chars-min";
