import type { NextFunction, Request, Response } from "express";
import { jwtVerify } from "jose";

// Subscriber-scoped auth (D001): merchantId is required, subscriberId is
// optional now so the Part 2 flow needs no auth redesign. Scope comes only
// from verified claims — never from client-supplied ids.
export interface AuthContext {
  merchantId: string;
  subscriberId?: string;
}

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthContext;
  }
}

const secret = process.env.JWT_SECRET;
// HS256 needs a key of at least 256 bits; fail fast on weak/missing secrets.
if (!secret || secret.length < 32) {
  throw new Error("JWT_SECRET must be set and at least 32 characters");
}
const key = new TextEncoder().encode(secret);

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  // RFC 7235: the auth scheme is case-insensitive.
  if (header?.slice(0, 7).toLowerCase() !== "bearer ") {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  try {
    // algorithms pinned to HS256: no alg-confusion acceptance (HS512 with
    // the same secret must fail).
    const { payload } = await jwtVerify(header.slice(7), key, {
      algorithms: ["HS256"],
    });
    const { exp } = payload;
    // Trimmed so a whitespace-only id can never become an empty scope.
    const merchantId =
      typeof payload.merchantId === "string" ? payload.merchantId.trim() : "";
    // exp must be present: eternal tokens are rejected even if signed well.
    if (!merchantId || typeof exp !== "number") {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    req.auth = { merchantId };
    const subscriberId =
      typeof payload.subscriberId === "string" ? payload.subscriberId.trim() : "";
    if (subscriberId) {
      req.auth.subscriberId = subscriberId;
    }
    next();
  } catch {
    // Bad signature, expiry, malformed token — generic 401, no details.
    res.status(401).json({ error: "unauthorized" });
  }
}

// Fail-closed accessor for routes mounted behind requireAuth.
export function getAuth(req: Request): AuthContext {
  if (!req.auth) {
    throw new Error("requireAuth middleware is not mounted on this route");
  }
  return req.auth;
}
