import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './tests',
	testMatch: /.*\.spec\.mjs/,
	reporter: [['list']],
	use: {
		baseURL: 'http://127.0.0.1:4321',
		...devices['Desktop Chrome'],
	},
	webServer: {
		command: 'npx astro preview --host 127.0.0.1 --port 4321',
		url: 'http://127.0.0.1:4321/',
		reuseExistingServer: false,
		timeout: 60_000,
	},
});
