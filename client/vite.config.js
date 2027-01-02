import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development, calls to /api/* are forwarded to the Express server,
// so the browser sees one origin and no CORS setup is needed.
// Ports can be overridden so two copies (e.g. two branches) can run side by side:
//   VITE_PORT=5184 API_PORT=5110 npm run dev --prefix client
const CLIENT_PORT = Number(process.env.VITE_PORT) || 5174;
const API_PORT = Number(process.env.API_PORT) || 5100;

// The dev server follows the API: once server/certs holds a pair (npm run
// cert:make), both ends speak https and the proxy trusts that one certificate
// by name. Nobody has to remember to change this file, and no copy of the app
// is ever left half-encrypted. HTTPS=0 forces plain http for a quick check.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CERTS = path.resolve(HERE, '../server/certs');
const key = path.join(CERTS, 'server.key');
const crt = path.join(CERTS, 'server.crt');
const secure = process.env.HTTPS !== '0' && fs.existsSync(key) && fs.existsSync(crt);

export default defineConfig({
  plugins: [react()],
  server: {
    port: CLIENT_PORT,
    strictPort: true,
    https: secure ? { key: fs.readFileSync(key), cert: fs.readFileSync(crt) } : undefined,
    proxy: {
      '/api': {
        target: `${secure ? 'https' : 'http'}://localhost:${API_PORT}`,
        changeOrigin: true,
        // the API's own certificate, named rather than trusted blindly
        ...(secure ? { ca: fs.readFileSync(crt), secure: true } : {}),
      },
    },
  },
});
