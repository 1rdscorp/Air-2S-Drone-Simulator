/**
 * The list of files the installed app keeps for flying without a network, and the small
 * program (service worker) that keeps them, filled in when the simulator is built. Plain
 * text work, used by `vite.config.ts`.
 */

/** The file the service worker is written to, next to `index.html`. */
export const SERVICE_WORKER_FILE = 'sw.js';

/**
 * What to keep, from every file of a build (paths from the build's folder, with `/`).
 * The page itself is kept as `./`, which is how the browser asks for it.
 */
export function precacheFiles(paths: readonly string[]): string[] {
  const kept = paths
    .map((path) => path.replace(/\\/g, '/').replace(/^\.?\//, ''))
    .filter(
      (path) =>
        path !== '' &&
        path !== SERVICE_WORKER_FILE &&
        !path.endsWith('.map') &&
        !path.split('/').some((part) => part.startsWith('.')),
    )
    .sort();
  return ['./', ...new Set(kept)];
}

/** The marks in the service worker's text that the build fills in. */
const VERSION_MARK = "'__CACHE_VERSION__'";
const FILES_MARK = "['__CACHE_FILES__']";

/**
 * The service worker with its version and its list of files filled in.
 * @param version changes whenever any file of the build does
 */
export function fillServiceWorker(
  template: string,
  version: string,
  files: readonly string[],
): string {
  if (!template.includes(VERSION_MARK) || !template.includes(FILES_MARK)) {
    throw new Error('The service worker has lost the marks the build fills in.');
  }
  return template
    .replace(VERSION_MARK, JSON.stringify(version))
    .replace(FILES_MARK, JSON.stringify(files));
}
