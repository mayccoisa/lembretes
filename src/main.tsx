import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './theme/tokens.css';
import { App } from './App';

// MODE é trocado no build: no desktop este ramo some do pacote.
const alvoWeb = import.meta.env.MODE === 'web';
// A captura pelo celular só existe no /app: o desktop nunca carrega a tela nem o service worker.
const ehCaptura = alvoWeb && new URLSearchParams(window.location.search).get('janela') === 'captura';
const TelaCaptura = lazy(() => import('./components/captura/TelaCaptura'));

if (alvoWeb) void import('./pwa/registrarPwa').then((m) => m.registrar());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {ehCaptura ? (
      <Suspense fallback={null}>
        <TelaCaptura />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>
);
