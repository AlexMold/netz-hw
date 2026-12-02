import { defineConfig, devices } from "@playwright/test";

// E2E against the real compose stack (D032). `npm run test:e2e` is
// self-sufficient: webServer brings the stack up (or reuses a running one)
// and waits for the web service. Browsers: `npx playwright install chromium`.
export default defineConfig({
	testDir: "./e2e",
	// One flow mutates one seeded subscription: never run specs in parallel.
	fullyParallel: false,
	workers: 1,
	reporter: [["list"]],
	use: {
		baseURL: "http://127.0.0.1:8081",
		trace: "retain-on-failure",
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
	webServer: {
		command: "docker compose up --build",
		url: "http://127.0.0.1:8081/",
		reuseExistingServer: true,
		timeout: 240_000,
		stdout: "ignore",
		stderr: "pipe",
	},
});
