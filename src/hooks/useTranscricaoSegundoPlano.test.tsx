import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Laco } from '../contracts/laco';
import { calcularCota } from '../contracts/planoVoz';
import { TEXTO_PROVISORIO } from '../contracts/textoACaminho';
import { aplicarEntrada, listarVinculos, reiniciarCacheVinculos } from '../services/textoACaminhoService';
import { useTranscricao, type UseTranscricao } from './useTranscricao';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Voz em segundo plano (item 5): o gravador e a fila são falsos; o teste decide quando o áudio chega.
let aoFimGravacao: ((d: { audio: Blob; segundos: number }) => void) | null = null;
const fila = { falhar: false, enviados: 0 };

vi.mock('../services/contaService', () => ({
  observarConta: (aoMudar: (conta: { uid: string } | null) => void) => {
    aoMudar({ uid: 'u1' });
    return () => undefined;
  },
}));
vi.mock('../services/transcricaoService', () => ({
  obterCotaVoz: async () => calcularCota('gratuito', 0),
  lerPendencia: () => null,
  guardarPendencia: () => undefined,
  apagarEntrada: async () => undefined,
  enviarAudio: async () => {
    if (fila.falhar) throw new Error('sem rede');
    fila.enviados += 1;
    return `entrada-${fila.enviados}`;
  },
  observarEntrada: () => () => undefined,
}));
vi.mock('../services/gravadorAudio', () => ({
  gravacaoDisponivel: () => true,
  iniciarGravacao: async (_tique: unknown, fim: (d: { audio: Blob; segundos: number }) => void) => {
    aoFimGravacao = fim;
    return { parar: () => undefined, cancelar: () => undefined };
  },
  PermissaoNegada: class extends Error {},
}));

let raiz: Root;
let atual: UseTranscricao;
function Sonda() {
  atual = useTranscricao(async () => undefined);
  return null;
}
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

beforeEach(async () => {
  localStorage.clear();
  reiniciarCacheVinculos();
  fila.falhar = false;
  fila.enviados = 0;
  aoFimGravacao = null;
  raiz = createRoot(document.createElement('div'));
  act(() => raiz.render(<Sonda />));
  for (let i = 0; i < 5 && !atual.disponivel; i++) await esperar();
});

afterEach(() => act(() => raiz.unmount()));

async function gravando() {
  act(() => atual.gravar());
  for (let i = 0; i < 5 && !aoFimGravacao; i++) await esperar();
  expect(atual.etapa.etapa).toBe('gravando');
}

describe('Parar e transcrever em segundo plano', () => {
  it('solta o microfone na hora, amarra quando a entrada existe e o texto chega ao laço', async () => {
    await gravando();
    const amarrar = vi.fn(async () => 'laco-1');
    let resultado: Promise<unknown> = Promise.resolve();
    act(() => {
      resultado = atual.pararEAmarrar!({ amarrar });
    });
    // O compositor fica livre antes de o áudio subir.
    expect(atual.etapa.etapa).toBe('parado');
    expect(amarrar).not.toHaveBeenCalled();

    await act(async () => {
      aoFimGravacao!({ audio: new Blob(['a']), segundos: 4 });
      await resultado;
    });
    expect(amarrar).toHaveBeenCalledTimes(1);
    await expect(resultado).resolves.toMatchObject({ amarrado: true });
    await esperar();
    expect(listarVinculos()).toEqual([{ entradaId: 'entrada-1', lacoId: 'laco-1', erro: null }]);

    // O texto pronto entra no laço amarrado com "Texto a caminho" (mecanismo da v0.13.0).
    const laco = { id: 'laco-1', modo: 'texto', texto: TEXTO_PROVISORIO, itens: [] } as unknown as Laco;
    const atualizar = vi.fn(async () => undefined);
    await aplicarEntrada(listarVinculos()[0], { status: 'pronta', texto: 'comprar pão', erro: null }, {
      lerLaco: () => laco,
      atualizar,
      apagarEntrada: async () => undefined,
      novoId: () => 'x',
    });
    expect(atualizar).toHaveBeenCalledWith({ id: 'laco-1', texto: 'comprar pão' });
  });

  it('uma gravação nova pode começar enquanto a anterior sobe, sem cruzar os vínculos', async () => {
    await gravando();
    let primeiro: Promise<unknown> = Promise.resolve();
    act(() => {
      primeiro = atual.pararEAmarrar!({ amarrar: async () => 'laco-a' });
    });
    act(() => aoFimGravacao!({ audio: new Blob(['a']), segundos: 2 }));
    aoFimGravacao = null;
    await gravando();
    let segundo: Promise<unknown> = Promise.resolve();
    act(() => {
      segundo = atual.pararEAmarrar!({ amarrar: async () => 'laco-b' });
    });
    await act(async () => {
      aoFimGravacao!({ audio: new Blob(['b']), segundos: 3 });
      await Promise.all([primeiro, segundo]);
    });
    await esperar();
    expect(listarVinculos().map((v) => `${v.entradaId}>${v.lacoId}`).sort()).toEqual(['entrada-1>laco-a', 'entrada-2>laco-b']);
  });

  it('envio que falha devolve o áudio, sem amarrar, para virar rascunho', async () => {
    fila.falhar = true;
    await gravando();
    const amarrar = vi.fn(async () => 'laco-1');
    const aoAudio = vi.fn();
    let resultado: Promise<{ amarrado: boolean; audio: unknown }> = Promise.resolve({ amarrado: false, audio: null });
    act(() => {
      resultado = atual.pararEAmarrar!({ amarrar, aoAudio });
    });
    await act(async () => {
      aoFimGravacao!({ audio: new Blob(['a']), segundos: 5 });
      await resultado;
    });
    const fim = await resultado;
    expect(fim.amarrado).toBe(false);
    expect(fim.audio).toMatchObject({ segundos: 5, extensao: 'webm' });
    expect(aoAudio).toHaveBeenCalledTimes(1);
    expect(amarrar).not.toHaveBeenCalled();
    expect(listarVinculos()).toEqual([]);
  });
});
