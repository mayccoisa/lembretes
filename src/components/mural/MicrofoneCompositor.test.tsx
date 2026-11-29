import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EtapaTranscricao } from '../../contracts/transcricao';
import type { UseTranscricao } from '../../hooks/useTranscricao';
import { CompositorLaco } from './CompositorLaco';
import { BotaoMicrofone, StatusTranscricao } from './MicrofoneCompositor';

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
      disponivel: true, etapa: { etapa: 'parado' }, gravar: vi.fn(), parar: vi.fn(), enviarArquivo: vi.fn(),
      tentarDeNovo: vi.fn(), dispensar: vi.fn(), registrarReceptor: vi.fn(), ...parcial,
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

  it('texto pronto entra no compositor aberto e vira rascunho', () => {
    const t = transcricao();
    const salvar = vi.fn();
    montar(t, salvar);
    expect(caixa.querySelector('[aria-label="Gravar áudio para transcrever"]')).not.toBeNull();
    const receptor = vi.mocked(t.registrarReceptor).mock.calls.map((c) => c[0]).find(Boolean);
    act(() => receptor?.('comprar pão'));
    expect(caixa.querySelector('textarea')?.value).toBe('comprar pão');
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
