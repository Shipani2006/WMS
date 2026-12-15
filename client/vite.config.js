import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development, calls to /api/* are forwarded to the Express server,
// so the browser sees one origin and no CORS setup is needed.
// Ports can be overridden so two copies (e.g. two branches) can run side by side:
//   VITE_PORT=5184 API_PORT=5110 npm run dev --prefix client
const CLIENT_PORT = Number(process.env.VITE_PORT) || 5174;
const API_PORT = Number(process.env.API_PORT) || 5100;

export default defineConfig({
  plugins: [react()],
  server: {
    port: CLIENT_PORT,
    strictPort: true,
    proxy: {
      '/api': {
        target: `http://localhost:${API_PORT}`,
        changeOrigin: true,
      },
    },
  },
});
