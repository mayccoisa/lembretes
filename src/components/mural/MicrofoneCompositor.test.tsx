import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EtapaTranscricao } from '../../contracts/transcricao';
import type { UseTranscricao } from '../../hooks/useTranscricao';
import { CompositorLaco } from './CompositorLaco';
import { BotaoMicrofone, CotaRodape, StatusTranscricao } from './MicrofoneCompositor';
import { ModalEditarLaco } from './ModalEditarLaco';
import type { Laco } from '../../contracts/laco';
import { segundosRestantesParaAviso } from '../../contracts/transcricao';
import { calcularCota } from '../../contracts/planoVoz';

const DEZEMBRO = new Date(2026, 11, 7);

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

  it('gravando, o Ditar some (os controles estão no painel) e ocupado desabilita o microfone', () => {
    act(() => raiz.render(<BotaoMicrofone etapa={{ etapa: 'gravando', segundos: 3 }} aoGravar={vi.fn()} aoParar={vi.fn()} />));
    expect(caixa.querySelector('button')).toBeNull();
    act(() => raiz.render(<BotaoMicrofone etapa={{ etapa: 'na_fila' }} aoGravar={vi.fn()} aoParar={vi.fn()} />));
    expect(caixa.querySelector('button')?.disabled).toBe(true);
    expect(caixa.textContent).toBe('Ditar');
  });

  it('cota esgotada desativa o Ditar e a linha diz quando volta, com o mês corrente', () => {
    act(() => raiz.render(<BotaoMicrofone etapa={{ etapa: 'parado' }} cota={calcularCota('gratuito', 7)} aoGravar={vi.fn()} />));
    expect(caixa.querySelector('button')?.disabled).toBe(false);
    act(() => raiz.render(<BotaoMicrofone etapa={{ etapa: 'parado' }} cota={calcularCota('gratuito', 10)} aoGravar={vi.fn()} />));
    expect(caixa.querySelector('button')?.disabled).toBe(true);
    act(() => raiz.render(<StatusTranscricao etapa={{ etapa: 'parado' }} cota={calcularCota('gratuito', 10)} agora={DEZEMBRO} aoTentarDeNovo={vi.fn()} aoDispensar={vi.fn()} />));
    expect(caixa.textContent).toBe('As 10 gravações de dezembro acabaram. Voltam em 1º de janeiro.');
    act(() => raiz.render(<BotaoMicrofone etapa={{ etapa: 'parado' }} cota={calcularCota('ilimitado', 40)} aoGravar={vi.fn()} />));
    expect(caixa.querySelector('button')?.disabled).toBe(false);
  });

  it('contador do rodapé só no gratuito', () => {
    act(() => raiz.render(<CotaRodape cota={calcularCota('gratuito', 7)} agora={DEZEMBRO} />));
    expect(caixa.querySelector('[data-cota-voz]')?.textContent).toBe('7 de 10 gravações em dezembro');
    act(() => raiz.render(<CotaRodape cota={calcularCota('gratuito', 10)} agora={DEZEMBRO} />));
    expect(caixa.querySelector('[data-cota-voz]')).toBeNull();
    act(() => raiz.render(<CotaRodape cota={calcularCota('ilimitado', 40)} agora={DEZEMBRO} />));
    expect(caixa.querySelector('[data-cota-voz]')).toBeNull();
  });
});

describe('microfone no CompositorLaco', () => {
  function transcricao(parcial: Partial<UseTranscricao> = {}): UseTranscricao {
    return {
      disponivel: true, cota: null, etapa: { etapa: 'parado' }, nivel: 0, gravar: vi.fn(), parar: vi.fn(), cancelar: vi.fn(),
      enviarArquivo: vi.fn(), tentarDeNovo: vi.fn(), dispensar: vi.fn(), podeAmarrarAntes: false, entregarAoLaco: vi.fn(), registrarReceptor: vi.fn(),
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

  it('com o áudio na fila Amarrar laço fica ativo sem texto e entrega a transcrição ao laço', async () => {
    const t = transcricao({ etapa: { etapa: 'na_fila' }, podeAmarrarAntes: true });
    const criar = vi.fn(async () => 'laco-7');
    act(() =>
      raiz.render(
        <CompositorLaco gatilhoFocoNovo={1} aoCriar={criar} aoImportarImagem={vi.fn()}
          aoSalvarRascunho={vi.fn()} aoLimparRascunho={vi.fn()} transcricao={t} />,
      ),
    );
    const achar = () => [...caixa.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Amarrar laço');
    if (!achar()) act(() => [...caixa.querySelectorAll('button')].find((b) => b.textContent?.includes('Amarrar um laço'))?.click());
    const botao = achar();
    expect(botao?.disabled).toBe(false);
    await act(async () => botao?.click());
    expect(criar).toHaveBeenCalledWith(expect.objectContaining({ texto: 'Texto a caminho' }));
    expect(t.entregarAoLaco).toHaveBeenCalledWith('laco-7');
  });

  it('sem áudio na fila e sem texto Amarrar laço segue desativado', () => {
    montar(transcricao());
    const achar = () => [...caixa.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Amarrar laço');
    if (!achar()) act(() => [...caixa.querySelectorAll('button')].find((b) => b.textContent?.includes('Amarrar um laço'))?.click());
    expect(achar()?.disabled).toBe(true);
  });

  it('esconde o microfone sem conta logada', () => {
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
    act(() => {
      void receptor?.('comprar pão');
    });
    // A interpretação da fala carrega sob demanda (import dinâmico).
    await vi.waitFor(() => expect(caixa.querySelector('textarea')?.value).toBe('comprar pão'));
    expect(salvar).toHaveBeenLastCalledWith(expect.objectContaining({ texto: 'comprar pão' }));
  });

  it('pronto: o cursor vai para o fim do texto que caiu', async () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 0;
    });
    const t = transcricao();
    montar(t);
    const receptor = vi.mocked(t.registrarReceptor).mock.calls.map((c) => c[0]).find(Boolean);
    act(() => {
      void receptor?.('comprar pão e leite');
    });
    await vi.waitFor(() => expect(caixa.querySelector('textarea')?.value).toBe('comprar pão e leite'));
    const campo = caixa.querySelector('textarea') as HTMLTextAreaElement;
    campo.setSelectionRange(0, 0);
    montar({ ...t, etapa: { etapa: 'pronto' } });
    await vi.waitFor(() => expect(campo.selectionStart).toBe(campo.value.length));
    expect(campo.selectionEnd).toBe(campo.value.length);
    expect(document.activeElement).toBe(campo);
    raf.mockRestore();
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
    disponivel: true, cota: null, etapa: { etapa: 'parado' }, nivel: 0, gravar: vi.fn(), parar: vi.fn(), cancelar: vi.fn(),
    enviarArquivo: vi.fn(), tentarDeNovo: vi.fn(), dispensar: vi.fn(), podeAmarrarAntes: false, entregarAoLaco: vi.fn(), registrarReceptor: vi.fn(),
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

  it('troca a frase de gravação pelo aviso e pinta tempo e linha de âmbar', () => {
    expect(status({ etapa: 'gravando', segundos: 30 })).toContain('Esc descarta');
    expect(caixa.querySelector('[data-aviso-limite]')).toBeNull();
    expect(caixa.querySelector('[data-tempo-aviso]')?.className).not.toContain('text-warning-ink');
    expect(status({ etapa: 'gravando', segundos: 110 })).toContain('Faltam 10 s');
    expect(caixa.querySelector('[data-aviso-limite]')?.getAttribute('role')).toBe('status');
    expect(caixa.querySelector('[data-tempo-aviso]')?.className).toContain('text-warning-ink');
    expect(caixa.querySelector('[data-trilho-aviso="sim"]')?.className).toContain('bg-warning-ink');
  });
});

describe('painel de voz por etapa', () => {
  function painel(etapa: EtapaTranscricao, extra: { celular?: boolean } = {}) {
    const fns = { parar: vi.fn(), cancelar: vi.fn(), tentar: vi.fn() };
    act(() =>
      raiz.render(
        <StatusTranscricao etapa={etapa} nivel={0.5} celular={extra.celular} aoParar={fns.parar}
          aoDispensar={fns.cancelar} aoTentarDeNovo={fns.tentar} />,
      ),
    );
    const botoes = Array.from(caixa.querySelectorAll('button')).map((b) => b.textContent?.replace('Esc', '').trim());
    return { fns, botoes, texto: caixa.textContent ?? '' };
  }
  const alturaDe = () => caixa.querySelector('[data-painel-voz]')?.outerHTML.match(/painel-voz-(pc|celular)/)?.[0];

  it('gravando: tempo grande, onda viva, Cancelar e Parar e transcrever', () => {
    const { fns, botoes, texto } = painel({ etapa: 'gravando', segundos: 42 });
    expect(texto).toContain('0:42');
    expect(texto).toContain('de 2:00');
    expect(caixa.querySelector('[data-onda-voz="viva"]')).not.toBeNull();
    expect(botoes).toEqual(['Cancelar', 'Parar e transcrever']);
    (caixa.querySelector('[aria-label="Parar gravação e transcrever"]') as HTMLButtonElement).click();
    (caixa.querySelector('[aria-label="Cancelar gravação sem enviar"]') as HTMLButtonElement).click();
    expect(fns.parar).toHaveBeenCalledOnce();
    expect(fns.cancelar).toHaveBeenCalledOnce();
  });

  it('na fila: relógio, frase do transcritor desligado e Cancelar', () => {
    const { botoes, texto } = painel({ etapa: 'na_fila' });
    expect(texto).toContain('Na fila');
    expect(texto).toContain('Se o transcritor estiver desligado, o texto chega quando ele ligar.');
    expect(botoes).toEqual(['Cancelar']);
  });

  it('na fila mostra quanto foi gravado', () => {
    const { texto } = painel({ etapa: 'na_fila', segundos: 42 });
    expect(texto).toContain('Na fila · 0:42 gravados');
  });

  it('transcrevendo: onda congelada com a faixa da marca', () => {
    const { botoes, texto } = painel({ etapa: 'transcrevendo' });
    expect(texto).toContain('Transcrevendo');
    expect(caixa.querySelector('[data-onda-voz="congelada"] .onda-varre')).not.toBeNull();
    expect(botoes).toEqual(['Cancelar']);
  });

  it('erro: alerta com título, motivo e Tentar de novo só quando dá para repetir', () => {
    const { fns, botoes, texto } = painel({ etapa: 'erro', mensagem: 'O áudio chegou sem fala.', podeRepetir: true });
    expect(caixa.querySelector('[role="alert"]')?.textContent).toContain('Não deu para transcrever');
    expect(texto).toContain('O áudio chegou sem fala.');
    expect(botoes).toEqual(['Tentar de novo']);
    (caixa.querySelector('button') as HTMLButtonElement).click();
    expect(fns.tentar).toHaveBeenCalledOnce();
    expect(painel({ etapa: 'erro', mensagem: 'x', podeRepetir: false }).botoes).toEqual([]);
  });

  it('altura fixa igual em todas as etapas, maior no celular', () => {
    const etapas: EtapaTranscricao[] = [
      { etapa: 'gravando', segundos: 5 },
      { etapa: 'enviando' },
      { etapa: 'na_fila' },
      { etapa: 'transcrevendo' },
      { etapa: 'erro', mensagem: 'x', podeRepetir: true },
    ];
    for (const e of etapas) {
      painel(e);
      expect(alturaDe()).toBe('painel-voz-pc');
      painel(e, { celular: true });
      expect(alturaDe()).toBe('painel-voz-celular');
    }
  });

  it('celular: Cancelar e a ação principal lado a lado com a régua de toque', () => {
    painel({ etapa: 'gravando', segundos: 5 }, { celular: true });
    const botoes = Array.from(caixa.querySelectorAll('button'));
    expect(botoes.map((b) => b.textContent?.trim())).toEqual(['Cancelar', 'Parar e transcrever']);
    for (const b of botoes) expect(b.className).toContain('celular:h-12');
  });
});

describe('gravando: medidor e cancelar (A-1, A-3)', () => {
  it('a onda acompanha o nível da voz', () => {
    act(() => raiz.render(<StatusTranscricao etapa={{ etapa: 'gravando', segundos: 3 }} nivel={1} aoParar={vi.fn()} aoDispensar={vi.fn()} aoTentarDeNovo={vi.fn()} />));
    const escala = (caixa.querySelector('[data-onda-voz] > span') as HTMLElement).style.transform;
    expect(escala).toBe('scaleY(1)');
  });

  it('Esc no compositor gravando cancela e não salva nem fecha', async () => {
    const t = transcricaoFalsa({ etapa: { etapa: 'gravando', segundos: 4 } });
    const criar = vi.fn();
    act(() =>
      raiz.render(
        <CompositorLaco gatilhoFocoNovo={1} aoCriar={criar} aoImportarImagem={vi.fn()}
          aoSalvarRascunho={vi.fn()} aoLimparRascunho={vi.fn()} transcricao={t} />,
      ),
    );
    await vi.waitFor(() => expect(caixa.querySelector('[data-painel-voz="gravando"]')).not.toBeNull());
    expect(caixa.querySelector('textarea')).toBeNull();
    teclarEsc(caixa.querySelector('[data-painel-voz]') as HTMLElement);
    expect(t.cancelar).toHaveBeenCalledOnce();
    expect(criar).not.toHaveBeenCalled();
    expect(caixa.querySelector('[data-painel-voz]')).not.toBeNull();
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

  it('sem conta logada o modal não mostra microfone', () => {
    montarModal(transcricaoFalsa({ disponivel: false }));
    expect(caixa.querySelector('[aria-label="Gravar áudio para transcrever"]')).toBeNull();
  });
});
