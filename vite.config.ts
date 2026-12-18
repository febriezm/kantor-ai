import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { auroraApiPlugin } from './server/vite-api.mjs';

export default defineConfig({
  plugins: [react(), auroraApiPlugin()],
});
