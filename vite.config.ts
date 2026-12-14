import { defineConfig } from 'vitest/config';

// En GitHub Pages el sitio vive en /<nombre-del-repo>/. En local, en la raíz.
const base = process.env.GITHUB_ACTIONS ? '/santa-tracker-3d/' : '/';

export default defineConfig({
  base,
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
