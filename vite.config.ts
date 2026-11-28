import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// mode web: mural do navegador em lembretes.maykcoisa.com.br/app (npm run web:build).
export default defineConfig(({ mode }) => ({
  ...(mode === 'web' ? {
    base: '/app/',
    define: { 'import.meta.env.VITE_ALVO': JSON.stringify('web') },
    build: { outDir: 'dist-web' },
  } : {}),
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    // O transcritor tem a própria suíte (node:test), rodada dentro de transcritor/.
    exclude: ['**/node_modules/**', 'dist/**', 'dist-web/**', 'transcritor/**'],
  },
}));
