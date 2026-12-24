import { readdir, readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';
import obfuscator from 'javascript-obfuscator';

/** WALLSHADER_RELATIVE=1 rewrites asset paths so index.html runs from any folder, known or not. */
const relativePaths = {
  name: 'relative-paths',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      if (!process.env.WALLSHADER_RELATIVE) return;
      const edit = async (url, f) => writeFile(url, f(await readFile(url, 'utf8')));
      await edit(new URL('index.html', dir), (s) => s.replace(/"\/(assets\/|favicon|apple-touch|site\.)/g, '"./$1'));
      const assets = new URL('assets/', dir);
      for (const name of await readdir(assets)) {
        if (name.endsWith('.css')) await edit(new URL(name, assets), (s) => s.replaceAll('url(/assets/', 'url(./'));
        if (name.endsWith('.js'))
          await edit(new URL(name, assets), (s) => s.replace(/return([`"'])\/\1\+/g, 'return$1../$1+'));
      }
    },
  },
};

/**
 * Scrambles the site's own code in the build. Libraries are left alone: they are public, and three.js runs on every frame.
 * WALLSHADER_PLAIN=1 builds without it, for reading a stack trace.
 */
const obfuscate = {
  name: 'obfuscate',
  apply: 'build',
  enforce: 'post',
  transform(code, id, options) {
    if (options?.ssr || process.env.WALLSHADER_PLAIN || !/\/src\/[^?]+\.ts$/.test(id)) return;
    const out = obfuscator.obfuscate(code, {
      compact: true,
      target: 'browser-no-eval',
      sourceType: 'module',
      seed: 1,
      ignoreImports: true,
      identifierNamesGenerator: 'mangled',
      stringArray: true,
      stringArrayThreshold: 0.75,
      stringArrayEncoding: ['none'],
      controlFlowFlattening: false,
      deadCodeInjection: false,
      selfDefending: false,
    });
    return { code: out.getObfuscatedCode(), map: null };
  },
};

export default defineConfig({
  // WALLSHADER_BASE=/path/ builds for a known sub-folder.
  base: process.env.WALLSHADER_BASE ?? '/',
  build: { assets: 'assets', inlineStylesheets: 'never' },
  devToolbar: { enabled: false },
  integrations: [relativePaths],
  vite: {
    plugins: [obfuscate],
    build: {
      target: 'esnext',
      chunkSizeWarningLimit: 1600,
      minify: 'terser',
      terserOptions: { module: true, ecma: 2022, compress: { passes: 2 } },
    },
    optimizeDeps: { include: ['three/webgpu', 'three/tsl', 'gsap', 'mediabunny'] },
  },
});
