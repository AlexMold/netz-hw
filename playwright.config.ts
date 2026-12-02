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
	projects: [
		{ name: "chromium", use: { ...devices["Desktop Chrome"] } },
		{
			// Demo recording (D033): the SAME spec and assertions, paced for a
			// human viewer. Only the timing is staged, never the behavior.
			name: "demo",
			use: {
				...devices["Desktop Chrome"],
				video: { mode: "on", size: { width: 1280, height: 720 } },
				launchOptions: { slowMo: 1400 },
			},
		},
	],
	webServer: {
		command: "docker compose up --build",
		url: "http://127.0.0.1:8081/",
		reuseExistingServer: true,
		timeout: 240_000,
		stdout: "ignore",
		stderr: "pipe",
	},
});
