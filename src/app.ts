import express from "express";
import ordersRouter from "./routes/orders";

// App factory: tests mount the same app without a listening socket.
export function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/v1", ordersRouter);
  return app;
}
