/** Registra o service worker do /app; só roda no alvo web, carregado sob demanda. */
export function registrar(): void {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .register('/app/sw.js', { scope: '/app/', type: 'module' })
    .catch((erro: unknown) => console.warn('Não foi possível registrar o service worker', erro));
}
