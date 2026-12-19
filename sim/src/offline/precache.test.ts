import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fillServiceWorker, precacheFiles } from './precache';

describe('the files kept for flying without a network', () => {
  it('are every file of the build but the service worker itself', () => {
    expect(
      precacheFiles([
        'index.html',
        'sw.js',
        'assets/index-abc.js',
        'assets\\index-abc.css',
        './manifest.webmanifest',
        'assets/index-abc.js.map',
        '.nojekyll',
        'assets/index-abc.js',
      ]),
    ).toEqual([
      './',
      'assets/index-abc.css',
      'assets/index-abc.js',
      'index.html',
      'manifest.webmanifest',
    ]);
  });
});

describe('the service worker', () => {
  const template = readFileSync(new URL('../../offline/sw.js', import.meta.url), 'utf8');

  it('gets its version and its files from the build', () => {
    const filled = fillServiceWorker(template, 'v1-abc', ['./', 'assets/a.js']);
    expect(filled).toContain('const VERSION = "v1-abc";');
    expect(filled).toContain('const FILES = ["./","assets/a.js"];');
    expect(filled).not.toContain('__CACHE_');
  });

  it('is refused when the marks are gone', () => {
    expect(() => fillServiceWorker('const VERSION = 1;', 'v', [])).toThrow(/marks/);
  });
});
