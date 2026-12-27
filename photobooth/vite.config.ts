import basicSsl from '@vitejs/plugin-basic-ssl';
import { defineConfig } from 'vitest/config';

// `--mode lan` serves over self-signed HTTPS: a tablet will not hand its camera
// to a plain http:// address.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'lan' ? [basicSsl()] : [],
  test: { include: ['tests/unit/**/*.test.ts'] },
}));
