// Dev-only: mint a subscriber-scoped token for local testing (D001).
// Usage: npm run token -- --merchant m-1 [--subscriber s-1] [--ttl 3600]
import { SignJWT } from "jose";

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("mint-token is a dev-only tool; refusing to run in production");
  }
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be set and at least 32 characters");
  }

  const merchantId = flag("--merchant")?.trim();
  if (!merchantId) {
    console.error(
      "usage: npm run token -- --merchant <id> [--subscriber <id>] [--ttl <seconds>]",
    );
    process.exit(1);
  }
  const subscriberId = flag("--subscriber")?.trim();
  const ttl = Number(flag("--ttl") ?? "3600");
  if (!Number.isInteger(ttl) || ttl < 1) {
    throw new Error("--ttl must be a positive integer");
  }

  const token = await new SignJWT({
    merchantId,
    ...(subscriberId ? { subscriberId } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`)
    .sign(new TextEncoder().encode(secret));
  console.log(token);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
