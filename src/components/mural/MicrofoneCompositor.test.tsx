import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EtapaTranscricao } from '../../contracts/transcricao';
import type { UseTranscricao } from '../../hooks/useTranscricao';
import { CompositorLaco } from './CompositorLaco';
import { BotaoMicrofone, StatusTranscricao } from './MicrofoneCompositor';
import { ModalEditarLaco } from './ModalEditarLaco';
import type { Laco } from '../../contracts/laco';
import { segundosRestantesParaAviso } from '../../contracts/transcricao';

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

function status(etapa: EtapaTranscricao, aoTentarDeNovo = vi.fn()) {
  act(() => raiz.render(<StatusTranscricao etapa={etapa} aoTentarDeNovo={aoTentarDeNovo} aoDispensar={vi.fn()} />));
  return caixa.textContent ?? '';
}

describe('estados da transcrição no compositor', () => {
  it('mostra cada estado com a frase certa', () => {
    expect(status({ etapa: 'parado' })).toBe('');
    expect(status({ etapa: 'gravando', segundos: 65 })).toContain('Gravando 1:05 de 2:00');
    expect(status({ etapa: 'enviando' })).toContain('Enviando o áudio');
    expect(status({ etapa: 'na_fila' })).toContain('o texto chega quando ele ligar');
    expect(status({ etapa: 'transcrevendo' })).toContain('Transcrevendo');
    expect(status({ etapa: 'pronto' })).toContain('Revise antes de amarrar');
  });

  it('erro mostra a frase e Tentar de novo só quando dá para repetir', () => {
    const tentar = vi.fn();
    expect(status({ etapa: 'erro', mensagem: 'Sem internet.', podeRepetir: true }, tentar)).toContain('Sem internet.');
    const botao = Array.from(caixa.querySelectorAll('button')).find((b) => b.textContent?.includes('Tentar de novo'));
    act(() => botao?.click());
    expect(tentar).toHaveBeenCalledOnce();
    status({ etapa: 'erro', mensagem: 'O microfone está bloqueado.', podeRepetir: false });
    expect(caixa.textContent).not.toContain('Tentar de novo');
  });

  it('gravando troca Falar por Parar e ocupado desabilita o microfone', () => {
    act(() => raiz.render(<BotaoMicrofone etapa={{ etapa: 'gravando', segundos: 3 }} aoGravar={vi.fn()} aoParar={vi.fn()} />));
    expect(caixa.querySelector('button')?.getAttribute('aria-label')).toBe('Parar gravação e transcrever');
    act(() => raiz.render(<BotaoMicrofone etapa={{ etapa: 'na_fila' }} aoGravar={vi.fn()} aoParar={vi.fn()} />));
    expect(caixa.querySelector('button')?.disabled).toBe(true);
  });
});

describe('microfone no CompositorLaco', () => {
  function transcricao(parcial: Partial<UseTranscricao> = {}): UseTranscricao {
    return {
      disponivel: true, etapa: { etapa: 'parado' }, nivel: 0, gravar: vi.fn(), parar: vi.fn(), cancelar: vi.fn(),
      enviarArquivo: vi.fn(), tentarDeNovo: vi.fn(), dispensar: vi.fn(), registrarReceptor: vi.fn(),
      assumirReceptor: vi.fn(() => () => undefined), ...parcial,
    };
  }
  const montar = (t?: UseTranscricao, salvar = vi.fn()) =>
    act(() =>
      raiz.render(
        <CompositorLaco gatilhoFocoNovo={1} aoCriar={vi.fn()} aoImportarImagem={vi.fn()}
          aoSalvarRascunho={salvar} aoLimparRascunho={vi.fn()} transcricao={t} />,
      ),
    );

  it('esconde o microfone para conta não liberada', () => {
    montar(transcricao({ disponivel: false }));
    expect(caixa.querySelector('[aria-label="Gravar áudio para transcrever"]')).toBeNull();
    montar(undefined);
    expect(caixa.querySelector('[aria-label="Gravar áudio para transcrever"]')).toBeNull();
  });

  it('texto pronto entra no compositor aberto e vira rascunho', async () => {
    const t = transcricao();
    const salvar = vi.fn();
    montar(t, salvar);
    expect(caixa.querySelector('[aria-label="Gravar áudio para transcrever"]')).not.toBeNull();
    const receptor = vi.mocked(t.registrarReceptor).mock.calls.map((c) => c[0]).find(Boolean);
    act(() => receptor?.('comprar pão'));
    // A interpretação da fala carrega sob demanda (import dinâmico).
    await vi.waitFor(() => expect(caixa.querySelector('textarea')?.value).toBe('comprar pão'));
    expect(salvar).toHaveBeenLastCalledWith(expect.objectContaining({ texto: 'comprar pão' }));
  });

  it('arquivo de áudio solto segue o caminho das imagens até a fila', () => {
    const t = transcricao();
    montar(t);
    const alvo = caixa.querySelector('[class*="rounded"]') as HTMLElement;
    const arquivo = new File(['x'], 'fala.webm', { type: 'audio/webm' });
    const ev = new Event('drop', { bubbles: true }) as Event & { dataTransfer: unknown };
    ev.dataTransfer = { files: [arquivo] };
    act(() => alvo.dispatchEvent(ev));
    expect(t.enviarArquivo).toHaveBeenCalledWith(arquivo);
  });
});

function transcricaoFalsa(parcial: Partial<UseTranscricao> = {}): UseTranscricao {
  return {
    disponivel: true, etapa: { etapa: 'parado' }, nivel: 0, gravar: vi.fn(), parar: vi.fn(), cancelar: vi.fn(),
    enviarArquivo: vi.fn(), tentarDeNovo: vi.fn(), dispensar: vi.fn(), registrarReceptor: vi.fn(),
    assumirReceptor: vi.fn(() => () => undefined), ...parcial,
  };
}

const teclarEsc = (alvo: Element) =>
  act(() => {
    alvo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });

describe('aviso de tempo (A-2)', () => {
  it('só avisa nos últimos 15 s', () => {
    expect(segundosRestantesParaAviso(100)).toBeNull();
    expect(segundosRestantesParaAviso(104.5)).toBeNull();
    expect(segundosRestantesParaAviso(105)).toBe(15);
    expect(segundosRestantesParaAviso(119.2)).toBe(1);
    expect(segundosRestantesParaAviso(130)).toBe(0);
  });

  it('troca a frase de gravação pelo aviso com cor de alerta', () => {
    expect(status({ etapa: 'gravando', segundos: 30 })).toContain('Esc descarta');
    expect(caixa.querySelector('[data-aviso-limite]')).toBeNull();
    expect(status({ etapa: 'gravando', segundos: 110 })).toContain('Faltam 10 s');
    expect(caixa.querySelector('[data-aviso-limite]')?.className).toContain('text-warning-ink');
  });
});

describe('gravando: medidor e cancelar (A-1, A-3)', () => {
  it('desenha o nível em barras e Cancelar descarta', () => {
    const cancelar = vi.fn();
    act(() =>
      raiz.render(
        <BotaoMicrofone etapa={{ etapa: 'gravando', segundos: 3 }} nivel={0.5} aoGravar={vi.fn()} aoParar={vi.fn()} aoCancelar={cancelar} />,
      ),
    );
    const barras = caixa.querySelectorAll('[data-medidor-nivel] > span');
    expect(barras).toHaveLength(5);
    expect(caixa.querySelectorAll('[data-acesa="sim"]')).toHaveLength(3);
    (caixa.querySelector('[aria-label="Cancelar gravação sem enviar"]') as HTMLButtonElement).click();
    expect(cancelar).toHaveBeenCalledOnce();
  });

  it('Esc no compositor gravando cancela e não salva nem fecha', () => {
    const t = transcricaoFalsa({ etapa: { etapa: 'gravando', segundos: 4 } });
    const criar = vi.fn();
    act(() =>
      raiz.render(
        <CompositorLaco gatilhoFocoNovo={1} aoCriar={criar} aoImportarImagem={vi.fn()}
          aoSalvarRascunho={vi.fn()} aoLimparRascunho={vi.fn()} transcricao={t} />,
      ),
    );
    teclarEsc(caixa.querySelector('textarea')!);
    expect(t.cancelar).toHaveBeenCalledOnce();
    expect(criar).not.toHaveBeenCalled();
    expect(caixa.querySelector('textarea')).not.toBeNull();
  });
});

describe('microfone no ModalEditarLaco (A-4)', () => {
  const laco = {
    id: 'l1', titulo: 'Mercado', modo: 'texto', texto: 'arroz', itens: [], corFita: 'amarelo', fixado: false,
    lembrarEm: null, recorrencia: null, intervaloRecorrencia: 1, imagemUrl: null, imagemNome: null,
  } as unknown as Laco;

  const montarModal = (t: UseTranscricao, salvar = vi.fn(async () => undefined), fechar = vi.fn(), base = laco) =>
    act(() =>
      raiz.render(
        <ModalEditarLaco laco={base} aoSalvar={salvar} aoImportarImagem={vi.fn()} aoFechar={fechar} transcricao={t} />,
      ),
    );

  it('assume o receptor e acrescenta o texto ao fim', async () => {
    const soltar = vi.fn();
    const t = transcricaoFalsa({ assumirReceptor: vi.fn(() => soltar) });
    montarModal(t);
    expect(caixa.querySelector('[aria-label="Gravar áudio para transcrever"]')).not.toBeNull();
    const receptor = vi.mocked(t.assumirReceptor).mock.calls[0][0];
    act(() => receptor('feijão'));
    // A interpretação da fala carrega sob demanda (import dinâmico).
    await vi.waitFor(() =>
      expect(Array.from(caixa.querySelectorAll('textarea')).map((c) => c.value)).toContain('arroz\nfeijão'),
    );
    act(() => raiz.render(<></>));
    expect(soltar).toHaveBeenCalledOnce();
  });

  it('no checklist o texto vira item novo', async () => {
    const t = transcricaoFalsa();
    const lista = { ...laco, modo: 'checklist', itens: [{ id: 'i1', texto: 'pão', concluido: false }] } as unknown as Laco;
    montarModal(t, undefined, undefined, lista);
    const receptor = vi.mocked(t.assumirReceptor).mock.calls[0][0];
    act(() => receptor('leite'));
    await vi.waitFor(() =>
      expect(Array.from(caixa.querySelectorAll('input')).map((c) => c.value)).toEqual(expect.arrayContaining(['pão', 'leite'])),
    );
  });

  it('Esc gravando cancela sem salvar nem fechar o modal', () => {
    const t = transcricaoFalsa({ etapa: { etapa: 'gravando', segundos: 2 } });
    const salvar = vi.fn(async () => undefined);
    const fechar = vi.fn();
    montarModal(t, salvar, fechar);
    teclarEsc(caixa.querySelector('[role="dialog"]')!);
    expect(t.cancelar).toHaveBeenCalledOnce();
    expect(salvar).not.toHaveBeenCalled();
    expect(fechar).not.toHaveBeenCalled();
  });

  it('sem conta liberada o modal não mostra microfone', () => {
    montarModal(transcricaoFalsa({ disponivel: false }));
    expect(caixa.querySelector('[aria-label="Gravar áudio para transcrever"]')).toBeNull();
  });
});
