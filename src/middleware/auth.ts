import type { NextFunction, Request, Response } from "express";
import { jwtVerify } from "jose";

// Subscriber-scoped auth (D001, amended by D018): merchantId is required,
// subscriberId is optional. Scope comes only from verified claims — never
// from client-supplied ids.
export interface AuthContext {
  merchantId: string;
  subscriberId?: string;
}

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthContext;
  }
}

// Fixed token contract (D018): issuer/audience pinned, lifetime capped,
// ids format-restricted (zero-width and exotic characters rejected).
export const TOKEN_ISSUER = "zenith-api";
export const TOKEN_AUDIENCE = "subscriber-client";
export const MAX_LIFETIME_S = 24 * 3600;
const ID_FORMAT = /^[\w-]{1,64}$/;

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
    // algorithms pinned to HS256; iss/aud validated by jose (D018).
    const { payload } = await jwtVerify(header.slice(7), key, {
      algorithms: ["HS256"],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });
    const { exp, iat } = payload;
    // A future `iat` would shrink exp−iat and bypass the lifetime cap, so
    // reject it beyond a small clock-skew allowance (ship security-F1).
    const nowS = Math.floor(Date.now() / 1000);
    const IAT_SKEW_S = 60;
    // Trimmed so a whitespace-only id can never become an empty scope.
    const merchantId =
      typeof payload.merchantId === "string" ? payload.merchantId.trim() : "";
    // exp AND iat required; lifetime capped at 24h (no eternal tokens).
    if (
      !merchantId ||
      !ID_FORMAT.test(merchantId) ||
      typeof exp !== "number" ||
      typeof iat !== "number" ||
      exp - iat > MAX_LIFETIME_S ||
      iat > nowS + IAT_SKEW_S
    ) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    req.auth = { merchantId };
    const subscriberId =
      typeof payload.subscriberId === "string" ? payload.subscriberId.trim() : "";
    // Optional claim: invalid values are dropped (falls back to merchant-only).
    if (subscriberId && ID_FORMAT.test(subscriberId)) {
      req.auth.subscriberId = subscriberId;
    }
    next();
  } catch {
    // Bad signature, expiry, wrong iss/aud, malformed token — generic 401.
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

// Subscriber-scoped endpoints require the subscriberId claim (D025): a valid
// merchant-only token gets 403, never data access.
export function requireSubscriber(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const auth = getAuth(req);
  if (!auth.subscriberId) {
    res.status(403).json({ error: "subscriber context required" });
    return;
  }
  next();
}
