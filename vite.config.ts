import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Resolve the base path for the build.
 *
 * - Local development, tests and local `npm run build` keep serving from "/".
 * - On GitHub Actions, GITHUB_REPOSITORY ("owner/repo") is set automatically,
 *   so project pages (https://<owner>.github.io/<repo>/) get base "/<repo>/".
 * - User/organisation sites (<owner>.github.io) stay at "/".
 * - VITE_BASE_PATH overrides everything (for example "/" for a custom domain,
 *   or a fixed "/Casino-Cards/" for a manual build).
 */
function pagesBase(): string {
  if (process.env.VITE_BASE_PATH) return process.env.VITE_BASE_PATH;
  const repo = process.env.GITHUB_REPOSITORY?.split('/')[1];
  if (!repo || repo.toLowerCase().endsWith('.github.io')) return '/';
  return `/${repo}/`;
}

export default defineConfig({
  base: pagesBase(),
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
