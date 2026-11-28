import { expect, it } from 'vitest';
import { resolverTelaEntradaConta } from './entradaConta';

const primeiraAbertura = {
  contaConectada: false, restaurandoSessao: false, contaIndisponivel: false,
  concluiuBoasVindas: false, capturaRapida: false, origemFormulario: null, acao: 'entrar',
} as const;

it('espera a sessão antes das boas-vindas e respeita a escolha local', () => {
  expect(resolverTelaEntradaConta(primeiraAbertura)).toBe('boas-vindas');
  expect(resolverTelaEntradaConta({ ...primeiraAbertura, restaurandoSessao: true })).toBe('aguardando');
  expect(resolverTelaEntradaConta({ ...primeiraAbertura, concluiuBoasVindas: true })).toBe('mural');
  expect(resolverTelaEntradaConta({ ...primeiraAbertura, contaConectada: true })).toBe('mural');
  expect(resolverTelaEntradaConta({ ...primeiraAbertura, contaIndisponivel: true })).toBe('mural');
});

it('abre a conta a partir do mural e prioriza a captura rápida durante o fluxo', () => {
  const formulario = { ...primeiraAbertura, origemFormulario: 'mural', concluiuBoasVindas: true, acao: 'criar' } as const;
  expect(resolverTelaEntradaConta(formulario)).toBe('criar');
  expect(resolverTelaEntradaConta({ ...formulario, capturaRapida: true })).toBe('mural');
});
