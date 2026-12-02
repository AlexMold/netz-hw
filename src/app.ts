import express, { type ErrorRequestHandler } from "express";
import ordersRouter from "./routes/orders";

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
  const known: Record<string, number> = {
    "entity.parse.failed": 400,
    "entity.too.large": 413,
    "charset.unsupported": 415,
  };
  const status = known[err?.type] ?? 500;
  // Never log request bodies (they may carry user input); diagnose 500s only.
  if (status === 500) console.error(err);
  const messages: Record<number, string> = {
    400: "invalid JSON body",
    413: "payload too large",
    415: "unsupported media type",
  };
  res.status(status).json({ error: messages[status] ?? "internal error" });
};

// App factory: tests mount the same app without a listening socket.
export function createApp() {
  const app = express();
  // Liveness probe for the container healthcheck: auth-free, no data, no DB
  // round-trip (readiness would need a scoped DB check — Part 2 decision).
  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use(express.json());
  app.use("/v1", ordersRouter);
  app.use(errorHandler);
  return app;
}
