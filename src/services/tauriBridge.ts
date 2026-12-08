import type { AtualizarLacoInput, Laco, NovoLacoInput } from '../contracts/laco';
import type { Pasta } from '../contracts/pastas';
import { APARENCIA_ATALHO_PADRAO, normalizarAparencia, type AparenciaAtalho } from '../contracts/pilulaBarrinha';

export type ModoAtalhoWindows = 'flutuante' | 'barra';

export function emAmbienteTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function tauriListarLacos(): Promise<Laco[]> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<Laco[]>('listar_lacos');
}

export async function tauriContaSincronizada(): Promise<string | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('conta_sincronizada');
}

export async function tauriVincularConta(uid: string): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('vincular_conta', { uid });
}

export async function tauriVersaoExternaBanco(): Promise<number> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('versao_externa_banco');
}

export async function tauriRegistrarNotificacaoLocal(id: string, lembrarEm: string, notificadoEm: string): Promise<boolean> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('registrar_notificacao_local', { id, lembrarEm, notificadoEm });
}

export async function tauriListarParaSincronizar(uid: string): Promise<Laco[]> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('listar_para_sincronizar', { uid });
}

export async function tauriAplicarLacoRemoto(uid: string, laco: Laco, local?: Laco): Promise<boolean> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('aplicar_laco_remoto', {
    uid, laco, versaoEsperada: local?.syncVersion ?? null, dataEsperada: local?.updatedAt ?? null,
  });
}

/** Vínculo laço e pasta do PC com a data própria dele (lacos.pasta_atualizada_em). */
export interface VinculoLocal { lacoId: string; pastaId: string | null; atualizadoEm: string }

/** Pastas do PC (inclusive apagadas) e vínculos datados, para comparar com a conta. */
export async function tauriListarPastasParaSincronizar(uid: string): Promise<{ pastas: Pasta[]; vinculos: VinculoLocal[] }> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('listar_pastas_para_sincronizar', { uid });
}

/** Aplica a pasta da conta se for mais nova; apagada na conta devolve os laços para Sem pasta. */
export async function tauriAplicarPastaRemota(uid: string, pasta: Pasta): Promise<boolean> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('aplicar_pasta_remota', { uid, pasta });
}

/** Aplica o vínculo da conta se for mais novo que a data do vínculo no PC. */
export async function tauriAplicarVinculoRemoto(uid: string, vinculo: VinculoLocal): Promise<boolean> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('aplicar_vinculo_remoto', { uid, ...vinculo });
}

export async function tauriLerImagemSincronizacao(nome: string): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke('ler_imagem_sincronizacao', { nome });
}

export async function tauriCriarLaco(input: NovoLacoInput): Promise<Laco> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<Laco>('criar_laco', { input });
}

export async function tauriAtualizarLaco(input: AtualizarLacoInput): Promise<Laco> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<Laco>('atualizar_laco', { input });
}

export async function tauriDesfazerLaco(id: string): Promise<Laco> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<Laco>('desfazer_laco', { id });
}

export async function tauriReamarrarLaco(id: string): Promise<Laco> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<Laco>('reamarrar_laco', { id });
}

export async function tauriExcluirLaco(id: string): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke<void>('excluir_laco', { id });
}

export async function tauriSalvarImagem(nome: string, dataUrl: string): Promise<string> {
  if (!emAmbienteTauri()) return dataUrl;
  const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');
  const caminhoAbsoluto = await invoke<string>('salvar_imagem_base64', {
    nome,
    dataUrl,
  });
  return convertFileSrc(caminhoAbsoluto);
}

export async function tauriAbrirMural(focarNovoLaco = false): Promise<void> {
  if (!emAmbienteTauri()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('abrir_mural', { focarNovoLaco });
}

export async function tauriObterModoAtalho(): Promise<ModoAtalhoWindows> {
  if (!emAmbienteTauri()) return 'flutuante';
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ModoAtalhoWindows>('obter_modo_atalho');
}

export async function tauriDefinirModoAtalho(
  modo: ModoAtalhoWindows
): Promise<ModoAtalhoWindows> {
  if (!emAmbienteTauri()) return modo;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ModoAtalhoWindows>('definir_modo_atalho', { modo });
}

export async function tauriObterAparenciaWidget(): Promise<AparenciaAtalho> {
  if (!emAmbienteTauri()) return APARENCIA_ATALHO_PADRAO;
  const { invoke } = await import('@tauri-apps/api/core');
  return normalizarAparencia(await invoke<string>('obter_aparencia_widget'));
}

/** Troca a aparência do atalho: o Rust muda o tamanho da janela mantendo o canto em que ela estava. */
export async function tauriDefinirAparenciaWidget(aparencia: AparenciaAtalho): Promise<AparenciaAtalho> {
  if (!emAmbienteTauri()) return aparencia;
  const { invoke } = await import('@tauri-apps/api/core');
  return normalizarAparencia(await invoke<string>('definir_aparencia_widget', { aparencia }));
}

export async function tauriAssinarAparenciaWidget(aoMudar: (aparencia: AparenciaAtalho) => void): Promise<() => void> {
  if (!emAmbienteTauri()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<string>('widget:aparencia', (ev) => aoMudar(normalizarAparencia(ev.payload)));
  return () => unlisten();
}

export async function tauriMostrarMenuWidget(): Promise<void> {
  if (!emAmbienteTauri()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('mostrar_menu_widget');
}

/** Cor media logo atras da bolinha flutuante, em RGB; null fora do Windows ou quando nao deu para ler. */
export async function tauriAmostrarCorFundoWidget(): Promise<[number, number, number] | null> {
  if (!emAmbienteTauri()) return null;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<[number, number, number] | null>('amostrar_cor_fundo_widget');
}

export async function tauriAbrirConfigBarraWindows(): Promise<void> {
  if (!emAmbienteTauri()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('abrir_config_barra_windows');
}

export async function tauriIniciarArrasteJanelaAtual(): Promise<void> {
  if (!emAmbienteTauri()) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().startDragging();
}

export async function tauriNotificarLembrete(titulo: string, corpo: string): Promise<void> {
  if (emAmbienteTauri()) {
    try {
      const { isPermissionGranted, requestPermission, sendNotification } = await import(
        '@tauri-apps/plugin-notification'
      );
      let permitido = await isPermissionGranted();
      if (!permitido) {
        const resp = await requestPermission();
        permitido = resp === 'granted';
      }
      if (permitido) {
        sendNotification({ title: titulo, body: corpo });
        return;
      }
    } catch {
      // Cai para Notification padrao caso plugin indisponivel
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  try {
    let permissao = Notification.permission;
    if (permissao === 'default') permissao = await Notification.requestPermission();
    if (permissao === 'granted') await mostrarNotificacaoWeb(titulo, corpo);
  } catch (erro) {
    // Aviso que não sai não pode derrubar quem chamou (criar, recarregar o mural).
    console.warn('Não foi possível mostrar a notificação', erro);
  }
}

/**
 * O Chrome do Android proíbe `new Notification` ("Illegal constructor"): lá a notificação
 * sai pelo service worker do /app. No PC o construtor funciona e é o caminho direto.
 */
async function mostrarNotificacaoWeb(titulo: string, corpo: string): Promise<void> {
  try {
    new Notification(titulo, { body: corpo });
    return;
  } catch (erro) {
    const registro = await navigator.serviceWorker?.getRegistration?.();
    if (!registro) throw erro;
    await registro.showNotification(titulo, { body: corpo });
  }
}

export async function tauriAssinarMudancas(aoMudar: () => void): Promise<() => void> {
  if (!emAmbienteTauri()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  const unlistenMudou = await listen('lacos:mudou', () => {
    aoMudar();
  });
  return () => {
    unlistenMudou();
  };
}

export async function tauriAssinarModoAtalho(
  aoMudarModo: (modo: ModoAtalhoWindows) => void
): Promise<() => void> {
  if (!emAmbienteTauri()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<ModoAtalhoWindows>('atalho:mudou', (ev) => {
    aoMudarModo(ev.payload);
  });
  return () => {
    unlisten();
  };
}

export async function tauriAssinarFocoNovoLaco(aoPedirNovo: () => void): Promise<() => void> {
  if (!emAmbienteTauri()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen('mural:focar-novo-laco', () => {
    aoPedirNovo();
  });
  return () => {
    unlisten();
  };
}

export async function tauriListarPastas(): Promise<Pasta[]> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<Pasta[]>('listar_pastas');
}

export async function tauriCriarPasta(nome: string): Promise<Pasta> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<Pasta>('criar_pasta', { nome });
}

export async function tauriRenomearPasta(id: string, nome: string): Promise<Pasta> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<Pasta>('renomear_pasta', { id, nome });
}

/** Apaga a pasta e devolve os laços dela para Sem pasta, na mesma transação. */
export async function tauriApagarPasta(id: string): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('apagar_pasta', { id });
}
