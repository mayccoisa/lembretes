import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FluxoConta from '../conta/FluxoConta';
import { CompositorLaco } from './CompositorLaco';

const sessao = vi.hoisted(() => ({
  conectada: false, fase: 'em-dia', iniciando: false, ativar: vi.fn(),
  online: true, ultimaEmDia: null as number | null,
}));

vi.mock('../../hooks/useConta', async () => {
  const { useState } = await import('react');
  return {
    useConta: () => {
      const [acao, mudarAcao] = useState('entrar');
      return {
        conta: sessao.conectada ? { uid: 'conta', email: 'pessoa@exemplo.test' } : null,
        acao, mudarAcao, email: '', iniciando: sessao.iniciando, indisponivel: false,
        ocupado: false, erro: '', aviso: '', setEmail: vi.fn(), enviarSenha: vi.fn(), sair: vi.fn(),
      };
    },
  };
});

vi.mock('../../hooks/useSincronizacao', () => ({
  ControladorSincronizacao: () => null,
  useSincronizacao: () => ({
    fase: sessao.fase, uid: 'conta', online: sessao.online, ultimaEmDia: sessao.ultimaEmDia,
    ativar: sessao.ativar, tentarNovamente: vi.fn(),
  }),
}));

function botao(nome: string, regiao: ParentNode = document) {
  const controle = Array.from(regiao.querySelectorAll('button')).find((item) =>
    (item.getAttribute('aria-label') || item.textContent || '').includes(nome),
  );
  if (!controle) throw new Error(`Botão ausente: ${nome}`);
  return controle;
}

describe('conta no mural', () => {
  let raiz: Root;
  let area: HTMLDivElement;
  const prototipo = HTMLDialogElement.prototype;
  const metodosOriginais = Object.getOwnPropertyDescriptors(prototipo);

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    sessao.conectada = false;
    sessao.fase = 'em-dia';
    sessao.iniciando = false;
    sessao.online = true;
    sessao.ultimaEmDia = null;
    sessao.ativar.mockClear();
    localStorage.clear();
    area = document.createElement('div');
    document.body.append(area);
    raiz = createRoot(area);
    Object.defineProperties(prototipo, {
      showModal: { configurable: true, value: function (this: HTMLDialogElement) { this.open = true; } },
      close: { configurable: true, value: function (this: HTMLDialogElement) { this.open = false; } },
    });
  });

  afterEach(() => {
    act(() => raiz.unmount());
    area.remove();
    for (const metodo of ['showModal', 'close']) {
      if (metodosOriginais[metodo]) Object.defineProperty(prototipo, metodo, metodosOriginais[metodo]);
      else Reflect.deleteProperty(prototipo, metodo);
    }
    vi.unstubAllGlobals();
  });

  function renderizar(gatilhoCaptura = 0) {
    act(() => raiz.render(<FluxoConta sincronizacaoDisponivel gatilhoCaptura={gatilhoCaptura}
      tema="claro" aoAlternarTema={() => {}}
      renderizarMural={(controle) => <>
        <header aria-label="Mural">{controle}</header>
        <CompositorLaco gatilhoFocoNovo={gatilhoCaptura} aoCriar={async () => {}}
          aoImportarImagem={async () => ({ url: '', nome: '' })} aoSalvarRascunho={() => {}} aoLimparRascunho={() => {}} />
      </>} />));
  }

  it('abre boas-vindas, oferece criação de conta e lembra a escolha local para a próxima abertura', () => {
    sessao.iniciando = true;
    renderizar();
    expect(area.querySelector('main h1')?.textContent).toContain('Abrindo Lembretes');
    sessao.iniciando = false;
    renderizar();
    expect(area.querySelector('main h1')?.textContent).toBe('Boas-vindas');
    act(() => botao('Criar conta', area.querySelector('main')!).click());
    expect(area.querySelector('main h1')?.textContent).toBe('Crie sua conta');
    expect(area.querySelector('dialog')).toBeNull();
    expect(document.activeElement?.id).toBe('conta-email');
    act(() => botao('Voltar ao início').click());
    act(() => botao('Continuar neste computador').click());
    expect(area.querySelector('main')).toBeNull();
    act(() => raiz.unmount());
    raiz = createRoot(area);
    renderizar();
    expect(area.querySelector('main')).toBeNull();
    expect(sessao.ativar).not.toHaveBeenCalled();
  });

  it('abre a entrada a partir do mural e devolve o foco ao pressionar Escape', () => {
    renderizar();
    act(() => botao('Continuar neste computador').click());
    const entrada = botao('Entrar na conta');
    act(() => entrada.click());
    expect(area.querySelector('main h1')?.textContent).toBe('Entre na sua conta');
    // R6: com a entrada na frente o mural não fica montado atrás.
    expect(area.querySelectorAll('main')).toHaveLength(1);
    expect(area.querySelector('[data-gatilho-conta]')).toBeNull();
    expect(area.querySelector('dialog')).toBeNull();
    expect(document.activeElement?.id).toBe('conta-email');
    expect(area.querySelector<HTMLInputElement>('#conta-senha')?.type).toBe('password');
    act(() => botao('Mostrar senha').click());
    expect(area.querySelector<HTMLInputElement>('#conta-senha')?.type).toBe('text');
    act(() => botao('Esqueci a senha').click());
    expect(area.querySelector('main h1')?.textContent).toBe('Redefina sua senha');
    expect(area.querySelector('#conta-senha')).toBeNull();
    act(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(area.querySelector('main')).toBeNull();
    // O mural remonta ao voltar da entrada: o foco cai no botão da conta novo, não no nó antigo.
    expect(entrada.isConnected).toBe(false);
    expect(document.activeElement).toBe(botao('Entrar na conta'));
  });

  it('prioriza a captura rápida quando o formulário está aberto', () => {
    renderizar();
    act(() => botao('Entrar', area.querySelector('main')!).click());
    expect(area.querySelector('main h1')?.textContent).toBe('Entre na sua conta');
    renderizar(1);
    expect(area.querySelector('main')).toBeNull();
    expect(area.querySelector('header')?.closest('[hidden]')).toBeNull();
    expect(document.activeElement).toBe(area.querySelector('textarea'));
    expect(sessao.ativar).not.toHaveBeenCalled();
  });

  it('mostra a conta conectada numa linha só e separa autenticação de erro na sincronização', async () => {
    sessao.conectada = true;
    renderizar();
    const controle = botao('Conta conectada:');
    expect(controle.textContent).toContain('pessoa@exemplo.test');
    expect(controle.querySelectorAll('[data-gatilho-conta]')).toHaveLength(0);
    expect(area.querySelectorAll('[data-gatilho-conta]')).toHaveLength(1);
    expect(controle.textContent).toContain('em dia');
    expect(selo()?.dataset.seloSincronizacao).toBe('neutro');
    act(() => controle.click());
    expect(area.querySelector('h2')?.textContent).toBe('Conta conectada');
    expect(area.querySelector('#conta-descricao')?.textContent).toBe('pessoa@exemplo.test');
    expect(area.querySelector('[role="status"]')?.textContent).toContain('Sincronização em dia');
    sessao.fase = 'erro';
    renderizar();
    expect(area.querySelector('h2')?.textContent).toBe('Conta conectada');
    expect(botao('Tentar novamente')).toBeTruthy();
    expect(controle.textContent).toContain('precisa de atenção');
    expect(selo()?.dataset.seloSincronizacao).toBe('atencao');
    expect(controle.title).toContain('precisa de atenção');
    expect(sessao.ativar).not.toHaveBeenCalled();
    sessao.fase = 'desligada';
    renderizar();
    await act(async () => botao('Ativar sincronização').click());
    expect(sessao.ativar).toHaveBeenCalledOnce();
  });

  function selo() {
    return area.querySelector<HTMLElement>('[data-selo-sincronizacao]');
  }

  it('mostra e-mail e sincronização como estados distintos da conta conectada', () => {
    sessao.conectada = true;
    sessao.ultimaEmDia = Date.now() - 2 * 60_000;
    renderizar();
    const controle = botao('Conta conectada');
    expect(controle.textContent).toContain('pessoa@exemplo.test');
    expect(controle.title).toContain('pessoa@exemplo.test');
    expect(controle.title).toContain('Sincronizado há 2 min');
    expect(controle.contains(selo())).toBe(true);
    expect(selo()?.getAttribute('aria-hidden')).toBe('true');
    expect(selo()?.dataset.curto).toBe('Sincronizado há 2 min');
    expect(selo()?.dataset.seloSincronizacao).toBe('neutro');
    expect(selo()?.className).toContain('text-ink-muted');
    act(() => controle.click());
    expect(area.querySelector('[role="status"]')?.textContent).toContain('Sincronizado há 2 min');
  });

  it('mostra a sincronização em andamento sem tom de alerta', () => {
    sessao.conectada = true;
    sessao.fase = 'sincronizando';
    renderizar();
    expect(selo()?.dataset.curto).toBe('Sincronizando');
    expect(selo()?.dataset.seloSincronizacao).toBe('andamento');
    expect(selo()?.className).not.toContain('warning');
    expect(selo()?.querySelector('svg')?.getAttribute('class')).toContain('animate-spin');
  });

  it('sem conexão avisa que tudo ficou salvo neste aparelho e não oferece tentar de novo', () => {
    sessao.conectada = true;
    sessao.fase = 'erro';
    sessao.online = false;
    renderizar();
    expect(selo()?.dataset.curto).toBe('Sem conexão');
    expect(selo()?.className).toContain('text-warning-ink');
    expect(botao('Conta conectada').textContent).toContain('Sem conexão');
    act(() => botao('Conta conectada').click());
    const status = area.querySelector('[role="status"]')?.textContent;
    expect(status).toContain('Sem conexão, tudo salvo neste aparelho.');
    expect(area.textContent).not.toContain('Tentar novamente');
  });

  it('sem conta não mostra estado de sincronização', () => {
    renderizar();
    act(() => botao('Continuar neste computador').click());
    expect(selo()).toBeNull();
  });
});
