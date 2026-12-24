import { readdir, readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';

/** WALLSHADER_RELATIVE=1 rewrites asset paths so index.html runs from any folder, known or not. */
const relativePaths = {
  name: 'relative-paths',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      if (!process.env.WALLSHADER_RELATIVE) return;
      const edit = async (url, f) => writeFile(url, f(await readFile(url, 'utf8')));
      await edit(new URL('index.html', dir), (s) => s.replaceAll('"/assets/', '"./assets/'));
      const assets = new URL('assets/', dir);
      for (const name of await readdir(assets)) {
        if (name.endsWith('.css')) await edit(new URL(name, assets), (s) => s.replaceAll('url(/assets/', 'url(./'));
        if (name.endsWith('.js'))
          await edit(new URL(name, assets), (s) => s.replace(/return([`"'])\/\1\+/g, 'return$1../$1+'));
      }
    },
  },
};

export default defineConfig({
  // WALLSHADER_BASE=/path/ builds for a known sub-folder.
  base: process.env.WALLSHADER_BASE ?? '/',
  build: { assets: 'assets', inlineStylesheets: 'never' },
  devToolbar: { enabled: false },
  integrations: [relativePaths],
  vite: {
    build: { target: 'esnext', chunkSizeWarningLimit: 1600 },
    optimizeDeps: { include: ['three/webgpu', 'three/tsl', 'gsap', 'mediabunny'] },
  },
});
