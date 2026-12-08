import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEXTO_PROVISORIO } from '../../contracts/textoACaminho';
import type { AudioEmMaos, OpcoesPararEAmarrar, UseTranscricao } from '../../hooks/useTranscricao';
import { apagarRascunho, lerEstadoRascunhos, listarRascunhosGravados as listarRascunhos, reiniciarLojaRascunhos } from '../../hooks/useRascunhos';
import { CompositorLaco } from './CompositorLaco';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root;
let caixa: HTMLDivElement;

const portas = {
  observarDono: (aoMudar: (d: string) => void) => {
    aoMudar('u1');
    return () => undefined;
  },
  criarNaEntrada: async () => ({ id: 'entrada-laco' }),
  enviarAudio: async () => null,
  vincular: () => undefined,
};

beforeEach(async () => {
  // O jsdom não tem URL de Blob; o player só precisa de uma.
  Object.assign(URL, { createObjectURL: () => 'blob:falso', revokeObjectURL: () => undefined });
  reiniciarLojaRascunhos(portas);
  for (const r of await listarRascunhos('u1')) await apagarRascunho(r.id);
  reiniciarLojaRascunhos(portas);
  caixa = document.createElement('div');
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});

afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
});

function transcricao(parcial: Partial<UseTranscricao> = {}): UseTranscricao {
  return {
    disponivel: true, cota: null, etapa: { etapa: 'parado' }, nivel: 0, gravar: vi.fn(), parar: vi.fn(), cancelar: vi.fn(),
    enviarArquivo: vi.fn(), tentarDeNovo: vi.fn(), dispensar: vi.fn(), podeAmarrarAntes: false, entregarAoLaco: vi.fn(),
    registrarReceptor: vi.fn(), assumirReceptor: vi.fn(() => () => undefined), ...parcial,
  };
}

/** Carregamentos sob demanda (lazy, IndexedDB) levam algumas voltas do relógio. */
async function esperarAte(condicao: () => boolean | Promise<boolean>, voltas = 40) {
  for (let i = 0; i < voltas; i++) {
    if (await condicao()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
  throw new Error('condição não chegou');
}

function digitar(campo: HTMLInputElement | HTMLTextAreaElement, valor: string) {
  const proto = campo instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(campo, valor);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const botao = (texto: RegExp) => [...caixa.querySelectorAll('button')].find((b) => texto.test(b.textContent ?? ''));
const campoTitulo = () => caixa.querySelector<HTMLInputElement>('input[placeholder="Título (opcional)"]');

function montar(t?: UseTranscricao, criar = vi.fn(async () => 'laco-1')) {
  const props = { gatilhoFocoNovo: 1, aoCriar: criar, aoImportarImagem: vi.fn(), aoSalvarRascunho: vi.fn(), aoLimparRascunho: vi.fn(), pastaAtual: 'pasta-1' };
  act(() => raiz.render(<CompositorLaco {...props} transcricao={t} />));
  return { criar, rerender: (novo: UseTranscricao) => act(() => raiz.render(<CompositorLaco {...props} transcricao={novo} />)) };
}

describe('CompositorLaco · rascunhos', () => {
  it('com conteúdo, Descartar vira Guardar rascunho: grava no IndexedDB e só então limpa', async () => {
    montar();
    expect(botao(/^Descartar$/)).toBeTruthy();
    digitar(caixa.querySelector('textarea')!, 'ligar para a escola');
    const guardar = botao(/^Guardar rascunho$/)!;
    expect(guardar).toBeTruthy();
    act(() => guardar.click());
    await esperarAte(() => caixa.querySelector('textarea') === null);
    const [r] = await listarRascunhos('u1');
    expect(r.campos).toMatchObject({ texto: 'ligar para a escola', pastaId: 'pasta-1' });
    // O compositor fechado mostra o chip; tocar abre a lista e o rascunho volta preenchido.
    await esperarAte(() => Boolean(botao(/Rascunhos\s*1/)));
    act(() => botao(/Rascunhos\s*1/)!.click());
    const linha = [...document.body.querySelectorAll('button')].find((b) => /ligar para a escola/.test(b.textContent ?? ''))!;
    act(() => linha.click());
    expect(caixa.querySelector('textarea')!.value).toBe('ligar para a escola');
  });

  it('transcrição com erro guarda o áudio e o que está escrito no rascunho', async () => {
    const audio: AudioEmMaos = { audio: new Blob(['som']), segundos: 9, extensao: 'webm' };
    const { rerender } = montar(transcricao());
    digitar(campoTitulo()!, 'Mercado');
    rerender(
      transcricao({ etapa: { etapa: 'erro', mensagem: 'A transcrição falhou.', podeRepetir: true }, lerUltimoAudio: () => audio }),
    );
    await esperarAte(async () => (await listarRascunhos('u1')).length === 1);
    const [r] = await listarRascunhos('u1');
    expect(r.campos.titulo).toBe('Mercado');
    expect(r.audio?.segundos).toBe(9);
    // O player do áudio guardado aparece no compositor.
    rerender(transcricao({ etapa: { etapa: 'parado' } }));
    await esperarAte(() => caixa.querySelector('[data-player-rascunho]') !== null);
  });

  it('Parar e transcrever amarra o laço com "Texto a caminho" e limpa o compositor na hora', async () => {
    let soltar: (v: { amarrado: boolean; audio: AudioEmMaos | null }) => void = () => undefined;
    let opcoesRecebidas: OpcoesPararEAmarrar | null = null;
    const pararEAmarrar = vi.fn((opcoes: OpcoesPararEAmarrar) => {
      opcoesRecebidas = opcoes;
      return new Promise<{ amarrado: boolean; audio: AudioEmMaos | null }>((ok) => (soltar = ok));
    });
    const { criar } = montar(transcricao({ etapa: { etapa: 'gravando', segundos: 4 }, pararEAmarrar }));
    act(() => caixa.querySelector<HTMLButtonElement>('[aria-label="Fixar laço no topo"]')!.click());
    await esperarAte(() => Boolean(botao(/Parar e transcrever/)));
    act(() => botao(/Parar e transcrever/)!.click());

    // Livre na hora: o compositor voltou ao zero antes de o áudio subir, e segue aberto.
    expect(caixa.querySelector('[aria-label="Fixar laço no topo"]')).toBeTruthy();
    await esperarAte(() => pararEAmarrar.mock.calls.length === 1);

    // A entrada existe na fila: o hook chama amarrar e o laço nasce com o que estava escrito.
    let lacoId: string | void = undefined;
    await act(async () => {
      lacoId = await opcoesRecebidas!.amarrar();
      soltar({ amarrado: true, audio: { audio: new Blob(['a']), segundos: 4, extensao: 'webm' } });
    });
    expect(lacoId).toBe('laco-1');
    expect(criar).toHaveBeenCalledWith(expect.objectContaining({ fixado: true, texto: TEXTO_PROVISORIO, pastaId: 'pasta-1' }));
    // Amarrado, o rascunho oculto do meio do caminho some sem aparecer na lista.
    await esperarAte(async () => (await listarRascunhos('u1')).length === 0);
    expect(lerEstadoRascunhos().lista).toHaveLength(0);
  });

  it('Parar e transcrever com o envio falhando deixa o áudio e o texto na lista de rascunhos', async () => {
    const pararEAmarrar = vi.fn(async () => ({ amarrado: false, audio: { audio: new Blob(['a']), segundos: 6, extensao: 'webm' as const } }));
    const { criar } = montar(transcricao({ etapa: { etapa: 'gravando', segundos: 6 }, pararEAmarrar }));
    digitar(campoTitulo()!, 'Banco');
    await esperarAte(() => Boolean(botao(/Parar e transcrever/)));
    act(() => botao(/Parar e transcrever/)!.click());
    await esperarAte(() => lerEstadoRascunhos().lista.length === 1);
    expect(lerEstadoRascunhos().lista[0]).toMatchObject({ campos: { titulo: 'Banco' }, audio: { segundos: 6 } });
    expect(criar).not.toHaveBeenCalled();
  });
});
