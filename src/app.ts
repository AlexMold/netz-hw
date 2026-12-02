import express, { type ErrorRequestHandler } from "express";
import cancellationRouter from "./routes/cancellation";
import ordersRouter from "./routes/orders";
import subscriptionsRouter from "./routes/subscriptions";
import { checkDatabaseReady } from "./repositories/health";

// Fail-closed JSON errors (D004/D007): known body-parser failures map to
// their client-error status, anything else → 500, generic bodies only.
// Replaces Express's default HTML error page, which leaks stack traces and
// filesystem paths when NODE_ENV is unset.
const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  // Review carry O3: if headers are already out, delegate to Express rather
  // than writing a second response.
  if (res.headersSent) {
    next(err);
    return;
  }
  // Known body-parser failures are CLIENT errors: map each to its own
  // status + generic message (review R2). Anything else fails closed as 500.
  const known: Record<string, { status: number; message: string }> = {
    "entity.parse.failed": { status: 400, message: "invalid JSON body" },
    "entity.too.large": { status: 413, message: "payload too large" },
    "charset.unsupported": { status: 415, message: "unsupported media type" },
    "encoding.unsupported": { status: 415, message: "unsupported content encoding" },
    "request.aborted": { status: 400, message: "request aborted" },
  };
  const mapped = known[err?.type];
  // Decompression failures arrive with status 400 and NO type (R2 probe).
  // Trust middleware-generated 4xx statuses only; everything else → 500.
  const errStatus = typeof err?.status === "number" ? err.status : 500;
  const status =
    mapped?.status ?? (errStatus >= 400 && errStatus < 500 ? errStatus : 500);
  const generic: Record<number, string> = {
    400: "invalid request body",
    413: "payload too large",
    415: "unsupported media type",
  };
  // Never log request bodies or whole error objects (S4); message only.
  if (status === 500) {
    console.error(err instanceof Error ? err.message : "unknown error");
  }
  res
    .status(status)
    .json({ error: mapped?.message ?? generic[status] ?? "internal error" });
};

// App factory: tests mount the same app without a listening socket.
export function createApp() {
  const app = express();
  // Liveness probe for the container healthcheck: auth-free, no data, no DB
  // round-trip (readiness would need a scoped DB check — Part 2 decision).
  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok" });
  });
  // Readiness probe (D027, health delta): DB reachability, auth-free, no
  // data, no internals. Deliberately NOT the container healthcheck — a DB
  // blip must not restart the API (D016 keeps liveness and readiness apart).
  app.get("/readyz", async (_req, res) => {
    try {
      await checkDatabaseReady();
      res.json({ status: "ready" });
    } catch {
      // A probe reports availability, never driver detail.
      res.status(503).json({ status: "unavailable" });
    }
  });
  app.use(express.json());
  app.use("/v1", ordersRouter);
  app.use("/v1", subscriptionsRouter);
  app.use("/v1", cancellationRouter);
  app.use(errorHandler);
  return app;
}
