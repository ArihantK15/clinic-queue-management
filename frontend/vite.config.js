import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the API is proxied, so the browser never hits CORS.
// For a deployed build set VITE_API_URL (e.g. https://your-api.onrender.com/api) at build time.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': process.env.VITE_PROXY_TARGET || 'http://localhost:4000' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.js'],
    globalSetup: ['./tests/globalSetup.js'],
    env: { VITE_API_URL: 'http://127.0.0.1:4300/api' },
    testTimeout: 30000,
    hookTimeout: 30000,
    fileParallelism: false, // files share one backend
  },
});
