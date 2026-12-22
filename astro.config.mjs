import { defineConfig } from 'astro/config';

// `base` is relative-friendly so the build can be served from any folder.
export default defineConfig({
  base: process.env.WALLSHADER_BASE ?? '/',
  build: { assets: 'assets', inlineStylesheets: 'never' },
  devToolbar: { enabled: false },
  vite: {
    build: { target: 'esnext', chunkSizeWarningLimit: 1600 },
    optimizeDeps: { include: ['three/webgpu', 'three/tsl', 'gsap', 'mediabunny'] },
  },
});
