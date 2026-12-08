import {
  lacoEstaOcultoAteProximoCiclo,
  lacoTemConteudoValido,
  lacoVenceHoje,
  type AtualizarLacoInput,
  type EstadoLaco,
  type Laco,
  type NovoLacoInput,
} from '../contracts/laco';
// O armazém do navegador só serve fora do app do PC: carrega sob demanda, fora do boot do mural.
const carregarLocal = () => import('./localStoreFallback');
import { tocarSomAmarrar, tocarSomDesatar } from './somFita';
import {
  emAmbienteTauri,
  tauriAbrirConfigBarraWindows,
  tauriAbrirMural,
  tauriAssinarFocoNovoLaco,
  tauriAssinarModoAtalho,
  tauriAssinarMudancas,
  tauriAtualizarLaco,
  tauriCriarLaco,
  tauriDefinirModoAtalho,
  tauriDesfazerLaco,
  tauriExcluirLaco,
  tauriIniciarArrasteJanelaAtual,
  tauriListarLacos,
  tauriMostrarMenuWidget,
  tauriObterAparenciaWidget,
  tauriDefinirAparenciaWidget,
  tauriAssinarAparenciaWidget,
  tauriAmostrarCorFundoWidget,
  tauriNotificarLembrete,
  tauriObterModoAtalho,
  tauriReamarrarLaco,
  tauriRegistrarNotificacaoLocal,
  tauriSalvarImagem,
  type ModoAtalhoWindows,
} from './tauriBridge';
import { emWeb } from './plataforma';
import { compararPorModo, type ModoOrdem } from './ordemLacos';
import { semAcento } from '../contracts/tags';

export type { ModoAtalhoWindows };

const CANAL_SYNC = 'lembretes-sync-canal';
const CHAVE_RASCUNHO = 'lembretes:rascunho-ativo:v1';
const CHAVE_RESUMO_HOJE = 'lembretes:resumo-diario:v1';

interface RegistroResumoDiario {
  dataLocal: string;
  quantidadeNotificada: number;
}

function chaveDataLocalHoje(ref = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${ref.getFullYear()}-${pad(ref.getMonth() + 1)}-${pad(ref.getDate())}`;
}

export function avisarOutrasAbas(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const canal = new BroadcastChannel(CANAL_SYNC);
  canal.postMessage({ tipo: 'mudou' });
  canal.close();
}

export function salvarRascunhoCompositor(input: NovoLacoInput): void {
  if (typeof localStorage === 'undefined') return;
  if (!lacoTemConteudoValido(input)) {
    localStorage.removeItem(CHAVE_RASCUNHO);
    return;
  }
  localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(input));
}

export function limparRascunhoCompositor(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(CHAVE_RASCUNHO);
}

export function lerRascunhoCompositor(): NovoLacoInput | null {
  if (typeof localStorage === 'undefined') return null;
  const bruto = localStorage.getItem(CHAVE_RASCUNHO);
  if (!bruto) return null;
  try {
    const parsed = JSON.parse(bruto) as NovoLacoInput;
    return lacoTemConteudoValido(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function recuperarRascunhoInterrompido(): Promise<Laco | null> {
  const pendente = lerRascunhoCompositor();
  if (!pendente) return null;
  limparRascunhoCompositor();
  return criarLaco(pendente, false);
}

export function ordenarLacos(
  lacos: Laco[],
  estado: EstadoLaco,
  agoraMs = Date.now(),
  modo: ModoOrdem = 'manual',
): Laco[] {
  const filtrados = lacos.filter((l) => {
    if (l.deletedAt !== null || l.estado !== estado) return false;
    if (estado === 'ativo' && lacoEstaOcultoAteProximoCiclo(l, agoraMs)) {
      return false;
    }
    return true;
  });
  return [...filtrados].sort((a, b) => {
    if (estado === 'ativo' && a.fixado !== b.fixado) {
      return a.fixado ? -1 : 1;
    }
    if (estado === 'ativo') return compararPorModo(a, b, modo);
    // Data de criação vale para todas as visões (O-9); nos outros modos, Desfeitos e Entrada
    // seguem a data de conclusão ou da última mudança.
    if (modo === 'recentes') return b.createdAt.localeCompare(a.createdAt);
    const refA = a.desfeitoEm ?? a.updatedAt;
    const refB = b.desfeitoEm ?? b.updatedAt;
    return refB.localeCompare(refA);
  });
}

export function listarAgendadosRecorrentes(
  lacos: Laco[],
  agoraMs = Date.now(),
  modo: ModoOrdem = 'manual',
): Laco[] {
  return lacos
    .filter((l) => l.deletedAt === null && lacoEstaOcultoAteProximoCiclo(l, agoraMs))
    .sort((a, b) =>
      modo === 'recentes'
        ? b.createdAt.localeCompare(a.createdAt)
        : (a.lembrarEm ?? a.ocultoAte ?? '').localeCompare(b.lembrarEm ?? b.ocultoAte ?? ''),
    );
}

export function listarVencendoHoje(lacos: Laco[], referencia = new Date()): Laco[] {
  return lacos
    .filter((l) => lacoVenceHoje(l, referencia))
    .sort((a, b) => (a.lembrarEm ?? '').localeCompare(b.lembrarEm ?? ''));
}

export function filtrarPorBusca(lacos: Laco[], busca: string): Laco[] {
  const termo = busca.trim().toLowerCase();
  if (!termo) return lacos;
  return lacos.filter((l) => {
    if (l.titulo.toLowerCase().includes(termo)) return true;
    if (l.texto.toLowerCase().includes(termo)) return true;
    if (l.itens.some((item) => item.texto.toLowerCase().includes(termo))) return true;
    if (l.imagemNome && l.imagemNome.toLowerCase().includes(termo)) return true;
    if (l.canalOrigem && l.canalOrigem.toLowerCase().includes(termo)) return true;
    // Busca por tag: "mercado" ou "#mercado" acham o laço com a tag, sem diferença de acento.
    const termoTag = semAcento(termo.replace(/^#/, ''));
    if (termoTag && l.tags.some((tag) => semAcento(tag).includes(termoTag))) return true;
    return false;
  });
}

export function lacoEstaVencido(laco: Laco, referenciaMs = Date.now()): boolean {
  if (laco.estado !== 'ativo' || !laco.lembrarEm) return false;
  if (lacoEstaOcultoAteProximoCiclo(laco, referenciaMs)) return false;
  const alvo = new Date(laco.lembrarEm).getTime();
  return !Number.isNaN(alvo) && alvo <= referenciaMs;
}

export async function listarLacos(): Promise<Laco[]> {
  if (emAmbienteTauri()) {
    return tauriListarLacos();
  }
  if (emWeb()) {
    const { aguardarFonteWeb } = await import('./fonteWebService');
    if (!(await aguardarFonteWeb())) return [];
  }
  return (await carregarLocal()).fallbackListarLacos();
}

export async function criarLaco(input: NovoLacoInput, somHabilitado = true): Promise<Laco> {
  if (!lacoTemConteudoValido(input)) {
    throw new Error('Informe um texto, item de lista ou imagem para amarrar o laco.');
  }
  const criado = emAmbienteTauri() ? await tauriCriarLaco(input) : (await carregarLocal()).fallbackCriarLaco(input);
  tocarSomAmarrar(somHabilitado);
  avisarOutrasAbas();
  return criado;
}

export async function atualizarLaco(input: AtualizarLacoInput): Promise<Laco> {
  const atualizado = emAmbienteTauri()
    ? await tauriAtualizarLaco(input)
    : (await carregarLocal()).fallbackAtualizarLaco(input);
  avisarOutrasAbas();
  return atualizado;
}

export async function desfazerLaco(id: string, somHabilitado = true): Promise<Laco> {
  tocarSomDesatar(somHabilitado);
  const desfeito = emAmbienteTauri() ? await tauriDesfazerLaco(id) : (await carregarLocal()).fallbackDesfazerLaco(id);
  avisarOutrasAbas();
  return desfeito;
}

export async function reamarrarLaco(id: string, somHabilitado = true): Promise<Laco> {
  tocarSomAmarrar(somHabilitado);
  const reamarrado = emAmbienteTauri()
    ? await tauriReamarrarLaco(id)
    : (await carregarLocal()).fallbackReamarrarLaco(id);
  avisarOutrasAbas();
  return reamarrado;
}

export async function excluirLaco(id: string): Promise<void> {
  if (emAmbienteTauri()) {
    await tauriExcluirLaco(id);
  } else {
    (await carregarLocal()).fallbackExcluirLaco(id);
  }
  avisarOutrasAbas();
}

export async function lerArquivoImagem(arquivo: File): Promise<{ url: string; nome: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Falha ao ler a imagem selecionada.'));
    reader.readAsDataURL(arquivo);
  });
  const nome = arquivo.name || `print-${Date.now()}.png`;
  const urlSalva = await tauriSalvarImagem(nome, dataUrl);
  return { url: urlSalva, nome };
}

export function montarTextoResumoHoje(vencendoHoje: Laco[]): {
  titulo: string;
  corpo: string;
} | null {
  const qtd = vencendoHoje.length;
  if (qtd === 0) return null;

  const resumoNomes = vencendoHoje
    .slice(0, 3)
    .map((l) => l.titulo || l.texto.slice(0, 42) || 'Lembrança com imagem')
    .join(' · ');

  if (qtd === 1) {
    return {
      titulo: '1 lembrete vence hoje',
      corpo: resumoNomes,
    };
  }
  return {
    titulo: `${qtd} lembretes vencem hoje`,
    corpo: `Para hoje: ${resumoNomes}`,
  };
}

export async function dispararResumoDiarioSeNecessario(
  lacos: Laco[],
  forcar = false
): Promise<boolean> {
  const deHoje = listarVencendoHoje(lacos);
  const mensagem = montarTextoResumoHoje(deHoje);
  if (!mensagem) return false;

  const hoje = chaveDataLocalHoje();
  if (!forcar && typeof localStorage !== 'undefined') {
    try {
      const salvo = localStorage.getItem(CHAVE_RESUMO_HOJE);
      if (salvo) {
        const reg = JSON.parse(salvo) as RegistroResumoDiario;
        if (reg.dataLocal === hoje && deHoje.length <= reg.quantidadeNotificada) {
          return false;
        }
      }
    } catch {
      // prossegue
    }
  }

  await tauriNotificarLembrete(mensagem.titulo, mensagem.corpo);
  if (typeof localStorage !== 'undefined') {
    const novoReg: RegistroResumoDiario = {
      dataLocal: hoje,
      quantidadeNotificada: deHoje.length,
    };
    localStorage.setItem(CHAVE_RESUMO_HOJE, JSON.stringify(novoReg));
  }
  return true;
}

export async function verificarNotificacoesPendentes(lacos: Laco[]): Promise<boolean> {
  const agoraMs = Date.now();
  let disparouAlgum = false;
  for (const laco of lacos) {
    if (laco.lembrarEm && lacoEstaVencido(laco, agoraMs) && !laco.notificadoEm) {
      const notificadoEm = new Date(agoraMs).toISOString();
      const nativo = emAmbienteTauri();
      if (nativo && !(await tauriRegistrarNotificacaoLocal(laco.id, laco.lembrarEm, notificadoEm))) continue;
      const titulo = laco.titulo || 'Laço esperando por você!';
      const corpo =
        laco.modo === 'checklist'
          ? laco.itens
              .filter((i) => !i.concluido)
              .map((i) => i.texto)
              .slice(0, 2)
              .join(' · ') || 'Confira os itens anotados no seu laço.'
          : laco.texto.slice(0, 110) || 'Abra seus lembretes para conferir a imagem.';
      await tauriNotificarLembrete(titulo, corpo);
      if (!nativo) await atualizarLaco({ id: laco.id, notificadoEm });
      disparouAlgum = true;
    }
  }
  return disparouAlgum;
}

export function assinarSincronizacaoExterna(aoMudar: () => void): () => void {
  let cancelarTauri: (() => void) | null = null;
  void tauriAssinarMudancas(aoMudar).then((fn) => {
    cancelarTauri = fn;
  });

  let cancelarWeb: (() => void) | null = null;
  let encerrado = false;
  if (emWeb()) {
    void import('./fonteWebService').then(({ assinarFonteWeb }) => {
      if (!encerrado) cancelarWeb = assinarFonteWeb(aoMudar);
    });
  }

  let canal: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    canal = new BroadcastChannel(CANAL_SYNC);
    canal.onmessage = () => aoMudar();
  }

  const aoMudarStorage = (ev: StorageEvent) => {
    if (ev.key?.startsWith('lembretes:')) aoMudar();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', aoMudarStorage);
  }

  return () => {
    encerrado = true;
    if (cancelarTauri) cancelarTauri();
    if (cancelarWeb) cancelarWeb();
    if (canal) canal.close();
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', aoMudarStorage);
    }
  };
}

export const acoesJanela = {
  emTauri: emAmbienteTauri,
  abrirMural: tauriAbrirMural,
  obterModoAtalho: tauriObterModoAtalho,
  definirModoAtalho: tauriDefinirModoAtalho,
  assinarModoAtalho: tauriAssinarModoAtalho,
  mostrarMenuWidget: tauriMostrarMenuWidget,
  obterAparenciaWidget: tauriObterAparenciaWidget,
  definirAparenciaWidget: tauriDefinirAparenciaWidget,
  assinarAparenciaWidget: tauriAssinarAparenciaWidget,
  amostrarCorFundoWidget: tauriAmostrarCorFundoWidget,
  abrirConfigBarraWindows: tauriAbrirConfigBarraWindows,
  iniciarArrasteJanelaAtual: tauriIniciarArrasteJanelaAtual,
  assinarFocoNovoLaco: tauriAssinarFocoNovoLaco,
};

export const testesInternos = {
  resetarBancoLocal: async (vazio = true) => {
    limparRascunhoCompositor();
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CHAVE_RESUMO_HOJE);
    }
    (await carregarLocal()).fallbackResetarParaTeste(vazio);
  },
};

const CANAL_VISAO_HOJE = 'lembretes-visao-hoje';

/** Pede ao mural (outra janela) que abra na lista de hoje: usado pela pílula da barrinha. */
export function pedirVisaoHoje(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const canal = new BroadcastChannel(CANAL_VISAO_HOJE);
  canal.postMessage('hoje');
  canal.close();
}

export function assinarPedidoVisaoHoje(aoPedir: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const canal = new BroadcastChannel(CANAL_VISAO_HOJE);
  canal.onmessage = () => aoPedir();
  return () => canal.close();
}
