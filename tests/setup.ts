// Env bootstrap: src/db.ts throws at import time without DATABASE_URL.
// Placeholders only — unit tests mock the pool; no real connection is made.
process.env.DATABASE_URL = "postgres://placeholder/test";
process.env.JWT_SECRET = "test-secret-placeholder";
