// Dev-only: mint a subscriber-scoped token for local testing (D001).
// Usage: npm run token -- --merchant m-1 [--subscriber s-1] [--ttl 3600]
import { SignJWT } from "jose";

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set");

  const merchantId = flag("--merchant");
  if (!merchantId) {
    console.error(
      "usage: npm run token -- --merchant <id> [--subscriber <id>] [--ttl <seconds>]",
    );
    process.exit(1);
  }
  const subscriberId = flag("--subscriber");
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
