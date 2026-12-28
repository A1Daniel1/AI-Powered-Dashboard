import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';

// En desarrollo Vite reenvía las llamadas al API, en el mismo PORT del .env de la raíz.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(import.meta.dirname, '..'), 'PORT');
  const api = `http://localhost:${env.PORT || 3000}`;
  return {
    plugins: [react()],
    server: { port: 5173, proxy: { '/health': api, '/api': api } },
  };
});
