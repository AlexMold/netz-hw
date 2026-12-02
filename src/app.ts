import express, { type ErrorRequestHandler } from "express";
import ordersRouter from "./routes/orders";

// Fail-closed JSON errors (D004/D007): body-parse failures → 400, anything
// else → 500, generic bodies only. Replaces Express's default HTML error
// page, which leaks stack traces and filesystem paths when NODE_ENV is unset.
const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err); // server-side only; never reaches the response
  const status = err?.type === "entity.parse.failed" ? 400 : 500;
  res
    .status(status)
    .json({ error: status === 400 ? "invalid JSON body" : "internal error" });
};

// App factory: tests mount the same app without a listening socket.
export function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/v1", ordersRouter);
  app.use(errorHandler);
  return app;
}
