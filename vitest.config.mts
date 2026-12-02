import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Collect source tests only: tsc also emits dist/tests, which must never
    // be collected (review T1, cycle 2).
    include: ["tests/**/*.test.ts"],
    setupFiles: ["./tests/setup.ts"],
  },
});
