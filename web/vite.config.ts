import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [react()],
	server: {
		// The shared machine config lives outside web/ (D026): the dev server
		// must be allowed to serve files from the repo root.
		fs: { allow: [".."] },
		proxy: {
			"/v1": "http://localhost:3000",
			// Dev token is served by the compose web service (D028).
			"/dev-token.json": "http://localhost:8081",
		},
	},
});
