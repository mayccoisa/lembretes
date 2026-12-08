import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';

// PWA do /app: manifesto e cor do tema só entram no HTML do alvo web.
const pwaNoHtml: Plugin = {
  name: 'lembretes-pwa-html',
  transformIndexHtml: () => [
    { tag: 'link', attrs: { rel: 'manifest', href: '/app/pwa/app.webmanifest' }, injectTo: 'head' },
    { tag: 'meta', attrs: { name: 'theme-color', content: '#fbf8f4' }, injectTo: 'head' },
  ],
};

// mode web: mural do navegador em lembretes.maykcoisa.com.br/app (npm run web:build).
export default defineConfig(({ mode, command }) => {
  // O build web usa as mesmas variáveis VITE_ do build de produção (.env.production*),
  // que o modo web não leria sozinho. O dev web continua sem conta.
  if (mode === 'web' && command === 'build') {
    for (const [nome, valor] of Object.entries(loadEnv('production', process.cwd(), 'VITE_'))) {
      process.env[nome] ??= valor;
    }
  }
  return {
  ...(mode === 'web' ? {
    base: '/app/',
    define: { 'import.meta.env.VITE_ALVO': JSON.stringify('web') },
    build: {
      outDir: 'dist-web',
      rollupOptions: {
        // O service worker sai em /app/sw.js, fora de assets/, para valer no escopo /app/.
        input: { main: 'index.html', sw: 'src/pwa/sw.ts' },
        output: { entryFileNames: (chunk: { name: string }) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
      },
    },
  } : {}),
  plugins: [react(), tailwindcss(), ...(mode === 'web' ? [pwaNoHtml] : [])],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    // Só no desenvolvimento: a página /app/autorizar fala com o servidor local de functions/scripts/servidor-emulador.ts.
    ...(process.env.LEMBRETES_PROXY_OAUTH ? { proxy: { '/oauth': process.env.LEMBRETES_PROXY_OAUTH } } : {}),
  },
  test: {
    environment: 'jsdom',
    globals: true,
    // O transcritor tem a própria suíte (node:test), rodada dentro de transcritor/.
    exclude: ['**/node_modules/**', 'dist/**', 'dist-web/**', 'transcritor/**'],
  },
  };
});
