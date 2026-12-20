import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { fillServiceWorker, precacheFiles, SERVICE_WORKER_FILE } from './src/offline/precache';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

/** Every file below a folder, as paths from that folder. */
function filesBelow(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)));
}

/**
 * Writes the service worker into a finished build: the list of every file of the build,
 * and a version that changes whenever one of them does. With it the installed app flies
 * without a network (see `offline/sw.js`).
 */
function offlineApp(): Plugin {
  let outDir = '';
  return {
    name: 'air2s-offline-app',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = precacheFiles(filesBelow(outDir));
      const hash = createHash('sha256');
      for (const file of files) {
        hash.update(file);
        hash.update(readFileSync(join(outDir, file === './' ? 'index.html' : file)));
      }
      const version = `${pkg.version}-${hash.digest('hex').slice(0, 12)}`;
      const template = readFileSync(new URL('./offline/sw.js', import.meta.url), 'utf8');
      writeFileSync(join(outDir, SERVICE_WORKER_FILE), fillServiceWorker(template, version, files));
    },
  };
}

export default defineConfig({
  // Relative paths so the build works under any URL, including GitHub Pages sub-folders.
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [offlineApp()],
  build: {
    target: 'es2022',
    // Three.js is a file of its own: it changes only when it is updated, so a browser
    // keeps it across releases. Every place but the test field is a file of its own too,
    // fetched when it is first flown in (`world/catalogue.ts`).
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: (id: string) => (id.includes('node_modules/three/') ? 'three' : undefined),
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
