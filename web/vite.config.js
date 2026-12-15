import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const extraHosts = (process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS || '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean);

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: [...extraHosts, 'localhost', '.localhost'],
    proxy: {
      '/api': {
        target: process.env.API_URL || 'http://api:8000',
        changeOrigin: true,
      },
      // Development-only mailbox viewer: the sandbox has no real mail provider,
      // so verification codes land in the bundled Mailpit catcher. This proxy is
      // part of the Vite dev server only and is not included in production builds.
      '/mailpit': {
        target: process.env.MAILPIT_URL || 'http://mailpit:8025',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/mailpit/, ''),
      },
    },
    watch: { usePolling: true, interval: 300 },
  },
});
