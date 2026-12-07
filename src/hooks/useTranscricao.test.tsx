import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntradaFila } from '../contracts/transcricao';
import { useTranscricao, type UseTranscricao } from './useTranscricao';
import { calcularCota } from '../contracts/planoVoz';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Fila falsa: a pendência guardada faz o hook escutar a entrada, e o teste decide quando ela fica pronta.
let aoFimGravacao: ((d: { audio: Blob; segundos: number }) => void) | null = null;
let aoEntrada: ((entrada: EntradaFila | null) => void) | null = null;
const gravacaoFalsa = { parar: vi.fn(), cancelar: vi.fn() };

vi.mock('../services/contaService', () => ({
  observarConta: (aoMudar: (conta: { uid: string } | null) => void) => {
    aoMudar({ uid: 'u1' });
    return () => undefined;
  },
}));
// Contador à mão: a config do vitest zera as implementações de vi.fn entre os testes.
const cotaFalsa = { leituras: 0, usadas: 3 };
vi.mock('../services/transcricaoService', () => ({
  obterCotaVoz: async () => {
    cotaFalsa.leituras += 1;
    return calcularCota('gratuito', cotaFalsa.usadas);
  },
  lerPendencia: () => 'entrada-1',
  guardarPendencia: vi.fn(),
  apagarEntrada: async () => undefined,
  enviarAudio: async () => 'entrada-2',
  observarEntrada: (_uid: string, _id: string, cb: (e: EntradaFila | null) => void) => {
    aoEntrada = cb;
    return () => undefined;
  },
}));
vi.mock('../services/gravadorAudio', () => ({
  gravacaoDisponivel: () => true,
  iniciarGravacao: async (_tique: unknown, fim: (d: { audio: Blob; segundos: number }) => void, aoNivel?: (n: number) => void) => {
    aoFimGravacao = fim;
    aoNivel?.(0.6);
    return gravacaoFalsa;
  },
  PermissaoNegada: class extends Error {},
}));

let raiz: Root;
let caixa: HTMLDivElement;
let atual: UseTranscricao;
const semCompositor = vi.fn(async () => undefined);

function Sonda() {
  atual = useTranscricao(semCompositor);
  return null;
}

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

beforeEach(async () => {
  aoEntrada = null;
  semCompositor.mockClear();
  gravacaoFalsa.cancelar.mockClear();
  caixa = document.createElement('div');
  raiz = createRoot(caixa);
  act(() => raiz.render(<Sonda />));
  for (let i = 0; i < 5 && !aoEntrada; i++) await esperar();
});

afterEach(() => act(() => raiz.unmount()));

const ficarPronta = async (texto: string) => {
  act(() => aoEntrada?.({ status: 'pronta', texto, erro: null }));
  await esperar();
};

describe('receptor ativo da transcrição', () => {
  it('modal aberto recebe o texto no lugar do compositor', async () => {
    const compositor = vi.fn();
    const modal = vi.fn();
    atual.registrarReceptor(compositor);
    atual.assumirReceptor(modal);
    await ficarPronta('leite');
    expect(modal).toHaveBeenCalledWith('leite');
    expect(compositor).not.toHaveBeenCalled();
    expect(semCompositor).not.toHaveBeenCalled();
  });

  it('modal que soltou devolve o texto ao compositor', async () => {
    const compositor = vi.fn();
    const modal = vi.fn();
    atual.registrarReceptor(compositor);
    const soltar = atual.assumirReceptor(modal);
    soltar();
    await ficarPronta('pão');
    expect(compositor).toHaveBeenCalledWith('pão');
    expect(modal).not.toHaveBeenCalled();
  });

  it('sem receptor nenhum o texto cria o laço transcrito', async () => {
    await ficarPronta('café');
    expect(semCompositor).toHaveBeenCalledWith('café');
  });

});

describe('gravação', () => {
  it('expõe o nível da voz e cancelar descarta sem enviar', async () => {
    act(() => aoEntrada?.({ status: 'erro', texto: null, erro: 'x' }));
    await esperar();
    act(() => atual.gravar());
    await esperar();
    expect(atual.etapa.etapa).toBe('gravando');
    expect(atual.nivel).toBeCloseTo(0.6);
    act(() => atual.cancelar());
    expect(gravacaoFalsa.cancelar).toHaveBeenCalledOnce();
    expect(atual.etapa.etapa).toBe('parado');
    expect(atual.nivel).toBe(0);
  });
});

describe('tempo na fila', () => {
  it('guarda os segundos gravados na etapa na_fila; a fila de outra sessão vem sem tempo', async () => {
    expect(atual.etapa).toEqual({ etapa: 'na_fila' });
    act(() => aoEntrada?.({ status: 'erro', texto: null, erro: 'x' }));
    await esperar();
    act(() => atual.gravar());
    await esperar();
    act(() => aoFimGravacao?.({ audio: new Blob(['a']), segundos: 42 }));
    for (let i = 0; i < 5 && atual.etapa.etapa !== 'na_fila'; i++) await esperar();
    expect(atual.etapa).toEqual({ etapa: 'na_fila', segundos: 42 });
    act(() => aoEntrada?.({ status: 'na_fila', texto: null, erro: null }));
    expect(atual.etapa).toEqual({ etapa: 'na_fila', segundos: 42 });
  });
});

describe('cota e amarrar na fila', () => {
  it('relê a cota depois que a transcrição fica pronta', async () => {
    await esperar();
    const antes = cotaFalsa.leituras;
    cotaFalsa.usadas = 4;
    await ficarPronta('pão');
    await esperar();
    expect(cotaFalsa.leituras).toBeGreaterThan(antes);
    expect(atual.cota?.usadas).toBe(4);
    cotaFalsa.usadas = 3;
  });

  it('na fila pode amarrar antes; entregar ao laço solta o compositor e guarda o vínculo', async () => {
    act(() => aoEntrada?.({ status: 'na_fila', texto: null, erro: null }));
    expect(atual.etapa.etapa).toBe('na_fila');
    expect(atual.podeAmarrarAntes).toBe(true);
    const vinculos = await import('../services/textoACaminhoService');
    vinculos.reiniciarCacheVinculos();
    localStorage.removeItem(vinculos.CHAVE_TEXTO_A_CAMINHO);
    act(() => atual.entregarAoLaco('laco-9'));
    await esperar();
    expect(atual.etapa.etapa).toBe('parado');
    expect(atual.podeAmarrarAntes).toBe(false);
    expect(vinculos.listarVinculos()).toEqual([{ entradaId: 'entrada-1', lacoId: 'laco-9', erro: null }]);
    vinculos.desvincular('entrada-1');
  });
});
