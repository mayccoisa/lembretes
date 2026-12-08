import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolverTelaEntradaConta } from '../contracts/entradaConta';
import { dataUrlParaBytes } from './fonteWebService';
import { plataformaAtual, recursosDaPlataforma } from './plataforma';

const base = {
  contaConectada: false, restaurandoSessao: false, contaIndisponivel: false,
  concluiuBoasVindas: true, capturaRapida: false, origemFormulario: null, acao: 'entrar' as const,
};

afterEach(() => {
  vi.unstubAllEnvs();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe('plataforma', () => {
  it('nos testes e no dev do navegador roda como local', () => {
    expect(plataformaAtual()).toBe('local');
  });

  it('com o build web roda como web', () => {
    vi.stubEnv('VITE_ALVO', 'web');
    expect(plataformaAtual()).toBe('web');
  });

  it('dentro do Tauri vale tauri mesmo com o alvo web', () => {
    vi.stubEnv('VITE_ALVO', 'web');
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    expect(plataformaAtual()).toBe('tauri');
  });

  it('na web esconde o que só existe no app nativo e exige conta', () => {
    expect(recursosDaPlataforma('web')).toEqual({
      widget: false, atalhoGlobal: false, autoUpdate: false,
      notificacoesNativas: false, sincronizacaoLocal: false, contaObrigatoria: true, conectarIaNoApp: false,
    });
    expect(recursosDaPlataforma('tauri')).toMatchObject({ widget: true, autoUpdate: true, contaObrigatoria: false });
  });
});

describe('entrada da conta no mural web', () => {
  it('sem sessão não abre o mural, nem com boas vindas concluídas nem por captura rápida', () => {
    expect(resolverTelaEntradaConta({ ...base, contaObrigatoria: true })).toBe('boas-vindas');
    expect(resolverTelaEntradaConta({ ...base, capturaRapida: true, contaObrigatoria: true })).toBe('boas-vindas');
  });

  it('restaurando a sessão mostra a espera e o formulário segue a ação', () => {
    expect(resolverTelaEntradaConta({ ...base, restaurandoSessao: true, contaObrigatoria: true })).toBe('aguardando');
    expect(resolverTelaEntradaConta({ ...base, origemFormulario: 'boas-vindas', acao: 'criar', contaObrigatoria: true })).toBe('criar');
  });

  it('logado abre o mural', () => {
    expect(resolverTelaEntradaConta({ ...base, contaConectada: true, contaObrigatoria: true })).toBe('mural');
  });

  it('no app nativo o modo local continua valendo', () => {
    expect(resolverTelaEntradaConta(base)).toBe('mural');
  });
});

describe('anexo colado na web', () => {
  it('converte data URL base64 em bytes com a extensão do modelo remoto', () => {
    const { bytes, tipo, extensao } = dataUrlParaBytes('data:image/png;base64,iVBORw==');
    expect(tipo).toBe('image/png');
    expect(extensao).toBe('png');
    expect(bytes.length).toBe(4);
  });

  it('recusa formato que o modelo remoto não aceita', () => {
    expect(() => dataUrlParaBytes('data:text/plain;base64,AAAA')).toThrow('Formato de imagem');
  });
});
