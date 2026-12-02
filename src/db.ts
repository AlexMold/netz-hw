import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

// Single shared pool; every query goes through the repository layer (see
// src/repositories), never through raw SQL in routes.
export const pool = new Pool({ connectionString });
