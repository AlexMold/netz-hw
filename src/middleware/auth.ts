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
if (!secret) {
  throw new Error("JWT_SECRET is not set");
}
const key = new TextEncoder().encode(secret);

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  try {
    // algorithms pinned to HS256: no alg-confusion acceptance.
    const { payload } = await jwtVerify(header.slice(7), key, {
      algorithms: ["HS256"],
    });
    const { merchantId, subscriberId, exp } = payload;
    // exp must be present: eternal tokens are rejected even if signed well.
    if (
      typeof merchantId !== "string" ||
      merchantId.length === 0 ||
      typeof exp !== "number"
    ) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    req.auth = { merchantId };
    if (typeof subscriberId === "string" && subscriberId.length > 0) {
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
