/* global console, process */
// Builds the gallery of the first flow's parts: node apps/web/gallery/build.mjs
// It is a page of its own in dist/ (not committed), outside the app's routes, so
// the live web app never serves it. Vite comes with vitest: nothing to install.
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const here = dirname(fileURLToPath(import.meta.url));
export const out = join(here, 'dist');

export async function build() {
  const vitest = createRequire(createRequire(join(here, '../package.json')).resolve('vitest'));
  const vite = await import(pathToFileURL(vitest.resolve('vite')).href);
  await vite.build({
    configFile: false,
    root: here,
    base: './',
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    resolve: {
      // The sources, so a change is seen without building the packages first.
      alias: Object.fromEntries(
        ['client', 'core', 'shared-types'].map((name) => [
          `@blueprint/${name}`,
          resolve(here, `../../../packages/${name}/src/index.ts`),
        ]),
      ),
    },
    // One script without modules: the page also opens from the disk.
    build: {
      outDir: out,
      emptyOutDir: true,
      modulePreload: false,
      chunkSizeWarningLimit: 4000,
      rollupOptions: { output: { format: 'iife' } },
    },
    plugins: [
      {
        name: 'opens-from-disk',
        transformIndexHtml: {
          order: 'post',
          handler: (html) =>
            html
              .replace(/<script type="module" crossorigin/g, '<script defer')
              .replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"'),
        },
      },
    ],
  });
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const started = Date.now();
  await build();
  console.log(`${join(out, 'index.html')} (${Date.now() - started} ms)`);
}
