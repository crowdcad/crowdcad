// Unit tests (vitest). The Playwright e2e suites live in tests/e2e and run separately.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // Installs the build's extension packs, as ExtensionsBoot does in the app.
    setupFiles: ['src/extensions/installed.ts'],
    environment: 'node',
    // A few tests read every source file or fill whole PDFs, which is slow while coverage is counted.
    testTimeout: 20_000,
    // npm run test:coverage. Counts every source file, tested or not.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/**/*.d.ts'],
      reporter: ['text-summary', 'json-summary', 'html'],
    },
  },
});
