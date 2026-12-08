import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConexaoIa } from '../../contracts/conexoesIa';

const servico = vi.hoisted(() => ({
  conexoes: [] as ConexaoIa[],
  observarConexoesIa: vi.fn(),
}));

vi.mock('../../services/conexoesIaService', () => ({
  observarConexoesIa: servico.observarConexoesIa,
  desconectarIa: vi.fn(),
}));

import { CartaoConecteIa } from './CartaoConecteIa';

const CLAUDE: ConexaoIa = { id: 'c-claude', clienteNome: 'Claude', criadaEm: '2026-12-01T12:00:00.000Z', ultimoUsoEm: '2026-12-08T09:30:00.000Z' };

describe('Cartão Conecte sua IA', () => {
  let raiz: Root;
  let area: HTMLDivElement;

  const montar = async (props: Parameters<typeof CartaoConecteIa>[0]) => {
    await act(async () => {
      raiz.render(<CartaoConecteIa {...props} />);
    });
    await act(async () => {
      await Promise.resolve();
    });
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    servico.conexoes = [];
    servico.observarConexoesIa.mockReset().mockImplementation((_uid: string, aoMudar: (c: ConexaoIa[]) => void) => {
      aoMudar([...servico.conexoes]);
      return () => {};
    });
    area = document.createElement('div');
    document.body.appendChild(area);
    raiz = createRoot(area);
  });

  afterEach(() => {
    act(() => raiz.unmount());
    area.remove();
    vi.unstubAllGlobals();
  });

  it('sem conexão: mostra o convite e o clique abre o Conectar IA', async () => {
    const aoAbrir = vi.fn();
    await montar({ uid: 'conta-teste', aoAbrir });
    expect(area.textContent).toContain('Conecte sua IA');
    expect(area.textContent).toContain('Crie e consulte laços pelo Claude ou ChatGPT');
    await act(async () => area.querySelector('button')!.click());
    expect(aoAbrir).toHaveBeenCalledTimes(1);
  });

  it('com conexão ativa: vira a linha discreta "IA conectada"', async () => {
    servico.conexoes = [CLAUDE];
    const aoAbrir = vi.fn();
    await montar({ uid: 'conta-teste', aoAbrir });
    expect(area.textContent).toBe('IA conectada');
    expect(area.querySelector('button')!.className).toContain('h-8');
    await act(async () => area.querySelector('button')!.click());
    expect(aoAbrir).toHaveBeenCalledTimes(1);
  });

  it('sem conta: o convite aparece e nada é lido do Firestore', async () => {
    await montar({ uid: null, aoAbrir: vi.fn() });
    expect(area.textContent).toContain('Conecte sua IA');
    expect(servico.observarConexoesIa).not.toHaveBeenCalled();
  });

  it('no navegador o cartão é um link para o tutorial do site', async () => {
    await montar({ uid: 'conta-teste', href: '/conectar-ia' });
    const link = area.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/conectar-ia');
    expect(link.textContent).toContain('Conecte sua IA');
  });
});
