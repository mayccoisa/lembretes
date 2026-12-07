import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EtapaTranscricao } from '../../contracts/transcricao';
import { fraseCotaEsgotadaCurta } from '../../contracts/cotaDoMes';
import { calcularCota } from '../../contracts/planoVoz';
import { DedoFlutuanteWidget, estadoVozBarrinha, type VozNoDedo } from './DedoFlutuanteWidget';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root;
let caixa: HTMLDivElement;

beforeEach(() => {
  caixa = document.createElement('div');
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});

afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
});

function voz(etapa: EtapaTranscricao, extra: Partial<VozNoDedo> = {}): VozNoDedo {
  return {
    etapa,
    nivel: 0.5,
    aviso: null,
    rotuloAtalho: 'Ctrl+Alt+M',
    aoComecar: vi.fn(),
    aoTerminar: vi.fn(),
    aoTentarDeNovo: vi.fn(),
    cota: null,
    ...extra,
  };
}

function barrinha(v: VozNoDedo) {
  act(() =>
    raiz.render(
      <DedoFlutuanteWidget
        modoJanelaNativa={false}
        tom="neutro"
        totalAtivos={5}
        quantidadePendentes={2}
        quantidadeVencidos={0}
        aoAbrirLembrancas={vi.fn()}
        aoIniciarArrasteNativo={async () => undefined}
        voz={v}
      />,
    ),
  );
  const estado = caixa.querySelector('[data-voz-barrinha]');
  return {
    estado: estado?.getAttribute('data-voz-barrinha') ?? null,
    texto: estado?.textContent ?? '',
    botoes: [...caixa.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')),
  };
}

describe('barrinha por estado da voz', () => {
  it('gravando: tempo, onda viva e botão de parar que encerra a gravação', () => {
    const v = voz({ etapa: 'gravando', segundos: 42 });
    const { estado, texto, botoes } = barrinha(v);
    expect(estado).toBe('gravando');
    expect(texto).toContain('0:42');
    expect(caixa.querySelector('[data-onda-voz="viva"]')).not.toBeNull();
    expect(botoes).toEqual(['Parar e transcrever']);
    act(() => (caixa.querySelector('[aria-label="Parar e transcrever"]') as HTMLButtonElement).click());
    expect(v.aoTerminar).toHaveBeenCalledOnce();
  });

  it('na fila: relógio, "Na fila" e o tempo gravado à direita', () => {
    const { estado, texto, botoes } = barrinha(voz({ etapa: 'na_fila', segundos: 42 }));
    expect(estado).toBe('fila');
    expect(texto).toBe('Na fila0:42');
    expect(botoes).toEqual([]);
  });

  it('na fila sem duração conhecida não inventa tempo', () => {
    expect(barrinha(voz({ etapa: 'na_fila' })).texto).toBe('Na fila');
  });

  it('transcrevendo: onda congelada com a faixa passando', () => {
    const { estado, texto } = barrinha(voz({ etapa: 'transcrevendo' }));
    expect(estado).toBe('transcrevendo');
    expect(texto).toBe('Transcrevendo');
    expect(caixa.querySelector('[data-onda-voz="congelada"] .onda-varre')).not.toBeNull();
  });

  it('pronto: "Laço amarrado"', () => {
    const { estado, texto } = barrinha(voz({ etapa: 'pronto' }));
    expect(estado).toBe('pronto');
    expect(texto).toBe('Laço amarrado');
  });

  it('erro que dá para repetir: botão só de ícone com nome que chama tentar de novo', () => {
    const v = voz({ etapa: 'erro', mensagem: 'Perdemos a conexão.', podeRepetir: true });
    const { estado, texto, botoes } = barrinha(v);
    expect(estado).toBe('erro');
    expect(texto).toBe('Não transcreveu');
    expect(botoes).toEqual(['Tentar de novo']);
    act(() => (caixa.querySelector('[aria-label="Tentar de novo"]') as HTMLButtonElement).click());
    expect(v.aoTentarDeNovo).toHaveBeenCalledOnce();
  });

  it('erro sem repetição não mostra o botão', () => {
    expect(barrinha(voz({ etapa: 'erro', mensagem: 'Microfone negado.', podeRepetir: false })).botoes).toEqual([]);
  });

  it('cota esgotada no atalho: microfone cortado e quando a voz volta', () => {
    const cota = calcularCota('gratuito', 10);
    expect(cota.esgotada).toBe(true);
    const { estado, texto, botoes } = barrinha(voz({ etapa: 'erro', mensagem: 'Acabou', podeRepetir: false }, { cota }));
    expect(estado).toBe('cota');
    expect(texto).toBe(fraseCotaEsgotadaCurta(new Date()));
    expect(botoes).toEqual([]);
  });

  it('parado: volta à barrinha normal com a pílula de hoje', () => {
    expect(estadoVozBarrinha(voz({ etapa: 'parado' }))).toBeNull();
    const { estado, botoes } = barrinha(voz({ etapa: 'parado' }));
    expect(estado).toBeNull();
    expect(botoes.length).toBe(1);
  });
});
