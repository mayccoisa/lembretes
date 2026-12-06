import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { mensagemDeErro } from './hooks/useConta';
import { publicarEstadoFonteWeb } from './services/estadoFonteWeb';
import { fallbackCriarLaco, fallbackResetarParaTeste } from './services/localStoreFallback';
import { TelaEntradaConta } from './components/conta/TelaEntradaConta';
import { AlternadorAba } from './components/ui/AlternadorAba';
import { CartaoLaco } from './components/mural/CartaoLaco';
import { ModalNotificacoesHoje } from './components/mural/ModalNotificacoesHoje';

const nada = async () => {};

function cartao() {
  fallbackResetarParaTeste();
  const laco = fallbackCriarLaco({ titulo: 'Compras', texto: '', imagemUrl: 'data:image/png;base64,AA==', modo: 'checklist', itens: [{ texto: 'Leite', concluido: false }] } as never);
  const html = renderToStaticMarkup(
    <CartaoLaco laco={laco} aoDesfazer={nada} aoReamarrar={nada} aoExcluir={nada} aoAlternarFixado={nada}
      aoAlternarItemChecklist={nada} aoEditar={() => {}} aoAmpliarImagem={() => {}} />,
  );
  return { laco, html };
}

describe('mural: textos por plataforma e nomes acessíveis', () => {
  afterEach(() => publicarEstadoFonteWeb(null));

  it('R1: o vazio de Hoje só cita o Windows quando há notificação nativa', () => {
    const props = { vencendoHoje: [], filtroHojeAtivo: false, aoAlternarFiltroHoje: () => {}, aoSelecionarLaco: () => {}, aoFechar: () => {} };
    expect(renderToStaticMarkup(<ModalNotificacoesHoje {...props} />)).not.toContain('Windows');
    expect(renderToStaticMarkup(<ModalNotificacoesHoje {...props} notificacoesNativas />)).toContain('notificação do Windows');
  });

  it('R2: a entrada só oferece "neste computador" quando a opção existe', () => {
    const props = { tela: 'boas-vindas' as const, dados: { ocupado: false } as never, origem: null, tema: 'claro' as const,
      aoAlternarTema: () => {}, aoEscolher: () => {}, aoVoltar: () => {} };
    expect(renderToStaticMarkup(<TelaEntradaConta {...props} />)).not.toContain('neste computador');
    expect(renderToStaticMarkup(<TelaEntradaConta {...props} aoContinuarLocalmente={() => {}} />)).toContain('Continuar neste computador');
  });

  it('R3: cada aba tem nome acessível com o contador', () => {
    const html = renderToStaticMarkup(<AlternadorAba valor="ativo" aoMudar={() => {}}
      opcoes={[{ id: 'ativo', rotulo: 'Ativos', contador: 3 }, { id: 'desfeito', rotulo: 'Desfeitos', contador: 0 }]} />);
    expect(html).toContain('aria-label="Ativos, 3"');
    expect(html).toContain('aria-label="Desfeitos, 0"');
  });

  it('R4: o checkbox do checklist leva o texto do item como nome', () => {
    expect(cartao().html).toMatch(/<input type="checkbox"[^>]*aria-label="Leite"/);
  });

  it('B1: a imagem que não subiu aparece no cartão com nova tentativa', () => {
    expect(cartao().html).not.toContain('Não foi possível salvar a imagem');
    const { laco } = cartao();
    publicarEstadoFonteWeb({ pendentes: 1, imagensComFalha: new Set([laco.id]), gravacaoFalhou: false });
    const html = renderToStaticMarkup(
      <CartaoLaco laco={laco} aoDesfazer={nada} aoReamarrar={nada} aoExcluir={nada} aoAlternarFixado={nada}
        aoAlternarItemChecklist={nada} aoEditar={() => {}} aoAmpliarImagem={() => {}} />,
    );
    expect(html).toContain('Não foi possível salvar a imagem.');
    expect(html).toContain('Tentar de novo');
  });

  it('senha errada diz o motivo; rede diz sem conexão; o resto fica genérico', () => {
    expect(mensagemDeErro({ code: 'auth/invalid-credential' })).toBe('E-mail ou senha incorretos.');
    expect(mensagemDeErro({ code: 'auth/wrong-password' })).toBe('E-mail ou senha incorretos.');
    expect(mensagemDeErro({ code: 'auth/network-request-failed' })).toMatch(/^Sem conexão/);
    expect(mensagemDeErro(new Error('???'))).toBe('Não foi possível concluir. Tente de novo.');
  });
});
