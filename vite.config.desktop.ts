import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist-desktop',
    emptyOutDir: true,
    rollupOptions: { input: 'desktop.html' }
  }
});
