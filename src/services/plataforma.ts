import { emAmbienteTauri } from './tauriBridge';

/**
 * Único ponto que diz onde o Lembretes está rodando.
 * tauri: app nativo, SQLite local é a fonte.
 * web: mural em /app, Firestore e Storage da conta logada são a fonte e a conta é obrigatória.
 * local: navegador de desenvolvimento e testes, persistência em localStorage.
 */
export type Plataforma = 'tauri' | 'web' | 'local';

export function plataformaAtual(): Plataforma {
  if (emAmbienteTauri()) return 'tauri';
  if (import.meta.env.VITE_ALVO === 'web') return 'web';
  return 'local';
}

export function emWeb(): boolean {
  return plataformaAtual() === 'web';
}

export function recursosDaPlataforma(plataforma = plataformaAtual()) {
  const nativo = plataforma === 'tauri';
  return {
    widget: plataforma !== 'web',
    atalhoGlobal: nativo,
    autoUpdate: nativo,
    notificacoesNativas: nativo,
    sincronizacaoLocal: nativo,
    contaObrigatoria: plataforma === 'web',
    /** No /app do navegador o Conectar IA é o tutorial do site; no PC, o modal. */
    conectarIaNoApp: plataforma !== 'web',
  };
}
