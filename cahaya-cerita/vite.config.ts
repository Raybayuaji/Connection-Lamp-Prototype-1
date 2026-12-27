import { defineConfig } from 'vite';

// The built page may only talk to its own origin, so a photo has nowhere to go.
const csp = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:", "font-src 'self' data:", "connect-src 'self'", "form-action 'none'", "base-uri 'none'",
].join('; ');

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900 },
  optimizeDeps: { exclude: ['manifold-3d'] },
  plugins: [{
    name: 'csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }],
  }],
});
