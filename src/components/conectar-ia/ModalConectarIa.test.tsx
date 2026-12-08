import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConexaoIa } from '../../contracts/conexoesIa';

/** Conexões de exemplo: Claude com último uso, ChatGPT recém conectado. */
const CONEXOES_EXEMPLO: ConexaoIa[] = [
  { id: 'c-claude', clienteNome: 'Claude', criadaEm: '2026-12-01T12:00:00.000Z', ultimoUsoEm: '2026-12-08T09:30:00.000Z' },
  { id: 'c-chatgpt', clienteNome: 'ChatGPT', criadaEm: '2026-12-07T15:00:00.000Z', ultimoUsoEm: null },
];

const servico = vi.hoisted(() => ({
  conexoes: [] as ConexaoIa[],
  aoMudar: null as null | ((c: ConexaoIa[]) => void),
  observarConexoesIa: vi.fn(),
  desconectarIa: vi.fn(),
}));

vi.mock('../../services/conexoesIaService', () => ({
  observarConexoesIa: servico.observarConexoesIa,
  desconectarIa: servico.desconectarIa,
}));

import ModalConectarIa from './ModalConectarIa';

describe('Modal Conectar IA pela conta', () => {
  let raiz: Root;
  let area: HTMLDivElement;
  const aoFechar = vi.fn();

  const texto = () => area.textContent ?? '';
  const botao = (rotulo: string) =>
    Array.from(area.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.getAttribute('aria-label') === rotulo || b.textContent?.trim() === rotulo,
    );
  const clicar = async (alvo: HTMLElement) => {
    await act(async () => {
      alvo.click();
    });
  };
  const abrir = async (props: Partial<Parameters<typeof ModalConectarIa>[0]> = {}) => {
    await act(async () => {
      raiz.render(<ModalConectarIa aoFechar={aoFechar} uid="conta-teste" {...props} />);
    });
    await act(async () => {
      await Promise.resolve();
    });
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    servico.conexoes = CONEXOES_EXEMPLO.map((c) => ({ ...c }));
    servico.observarConexoesIa.mockReset().mockImplementation((_uid: string, aoMudar: (c: ConexaoIa[]) => void) => {
      servico.aoMudar = aoMudar;
      aoMudar([...servico.conexoes]);
      return () => {};
    });
    servico.desconectarIa.mockReset().mockImplementation(async (_uid: string, id: string) => {
      servico.conexoes = servico.conexoes.filter((c) => c.id !== id);
    });
    aoFechar.mockReset();
    area = document.createElement('div');
    document.body.appendChild(area);
    raiz = createRoot(area);
  });

  afterEach(() => {
    act(() => raiz.unmount());
    area.remove();
    vi.unstubAllGlobals();
  });

  it('mostra o endereço da nuvem, os passos por cliente e nenhum token', async () => {
    await abrir();
    expect(texto()).toContain('https://lembretes-mayccoisa.web.app/mcp');
    expect(texto()).toContain('Adicionar conector personalizado');
    expect(texto()).toContain('modo desenvolvedor');
    expect(texto()).toContain('claude mcp add --transport http lembretes https://lembretes-mayccoisa.web.app/mcp');
    expect(texto()).not.toMatch(/token|127\.0\.0\.1|lmb_/i);
    expect(botao('Copiar endereço do conector')).toBeTruthy();
  });

  it('lista as conexões da conta com data de conexão e último uso', async () => {
    await abrir();
    expect(servico.observarConexoesIa).toHaveBeenCalledWith('conta-teste', expect.any(Function), expect.any(Function));
    const itens = area.querySelectorAll('ul > li');
    expect(itens).toHaveLength(2);
    expect(itens[0].textContent).toContain('Claude');
    expect(itens[0].textContent).toContain('último uso');
    expect(itens[1].textContent).toContain('ChatGPT');
    expect(itens[1].textContent).toContain('último uso: sem registro');
  });

  it('Desconectar pede confirmação e só então apaga a conexão', async () => {
    await abrir();
    await clicar(botao('Desconectar Claude')!);
    expect(servico.desconectarIa).not.toHaveBeenCalled();
    expect(texto()).toContain('Claude perde o acesso aos seus laços');

    await clicar(botao('Cancelar')!);
    expect(servico.desconectarIa).not.toHaveBeenCalled();
    expect(area.querySelectorAll('ul > li')).toHaveLength(2);

    await clicar(botao('Desconectar Claude')!);
    const confirmar = area.querySelector<HTMLElement>('[role="group"] button:last-child')!;
    await clicar(confirmar);
    expect(servico.desconectarIa).toHaveBeenCalledWith('conta-teste', 'c-claude');
    expect(area.querySelectorAll('ul > li')).toHaveLength(1);
    expect(texto()).toContain('Claude desconectado.');
  });

  it('falha ao desconectar mantém a linha e explica o que fazer', async () => {
    servico.desconectarIa.mockRejectedValueOnce(new Error('offline'));
    await abrir();
    await clicar(botao('Desconectar ChatGPT')!);
    await clicar(area.querySelector<HTMLElement>('[role="group"] button:last-child')!);
    expect(area.querySelectorAll('ul > li')).toHaveLength(2);
    expect(texto()).toContain('Confira a internet e tente de novo');
  });

  it('sem conta: não lê o Firestore e pede para entrar', async () => {
    const aoEntrar = vi.fn();
    await abrir({ uid: null, aoEntrar });
    expect(servico.observarConexoesIa).not.toHaveBeenCalled();
    expect(texto()).toContain('Entre na sua conta do Lembretes para conectar uma IA');
    await clicar(botao('Entrar na conta')!);
    expect(aoEntrar).toHaveBeenCalledTimes(1);
  });

  it('conta sem conexões mostra o estado vazio', async () => {
    servico.conexoes = [];
    await abrir();
    expect(texto()).toContain('Nenhuma IA conectada ainda');
  });
});
