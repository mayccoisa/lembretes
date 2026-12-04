import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FILTRO_TODAS, filtrarPorPasta } from '../contracts/pastas';
import { atualizarLaco, criarLaco, listarLacos, testesInternos } from './lacosService';
import { fallbackResetarPastasParaTeste } from './localStoreFallback';
import { apagarPasta, criarPasta, listarPastas, MENSAGEM_CONTA_FECHADA, renomearPasta } from './pastasService';

describe('pastasService · navegador sem conta', () => {
  beforeEach(() => {
    testesInternos.resetarBancoLocal(true);
    fallbackResetarPastasParaTeste();
  });

  it('cria pastas e lista em ordem de nome sem acento', async () => {
    await criarPasta('  Trabalho  ');
    await criarPasta('Água');
    const pastas = await listarPastas();
    expect(pastas.map((pasta) => pasta.nome)).toEqual(['Água', 'Trabalho']);
  });

  it('recusa criar com nome vazio ou repetido', async () => {
    await criarPasta('Casa');
    await expect(criarPasta('   ')).rejects.toThrow('Dê um nome para a pasta.');
    await expect(criarPasta('casa')).rejects.toThrow('Já existe uma pasta com esse nome.');
  });

  it('renomeia, aceita mudar só a caixa e recusa nome de outra pasta', async () => {
    const casa = await criarPasta('Casa');
    await criarPasta('Mercado');
    await expect(renomearPasta(casa.id, 'MERCADO')).rejects.toThrow('Já existe uma pasta com esse nome.');
    const renomeada = await renomearPasta(casa.id, 'CASA');
    expect(renomeada.nome).toBe('CASA');
  });

  it('apagar devolve os laços para Sem pasta e não apaga laço nenhum', async () => {
    const casa = await criarPasta('Casa');
    const outra = await criarPasta('Outra');
    const dentro = await criarLaco({ texto: 'Pagar luz', pastaId: casa.id }, false);
    const naOutra = await criarLaco({ texto: 'Ligar', pastaId: outra.id }, false);
    await criarLaco({ texto: 'Solto' }, false);

    await apagarPasta(casa.id);

    expect((await listarPastas()).map((pasta) => pasta.id)).toEqual([outra.id]);
    const lacos = await listarLacos();
    expect(lacos).toHaveLength(3);
    expect(lacos.find((laco) => laco.id === dentro.id)?.pastaId).toBeNull();
    expect(lacos.find((laco) => laco.id === naOutra.id)?.pastaId).toBe(outra.id);
  });

  it('move o laço entre pastas pelo atualizarLaco e mantém a pasta quando não informada', async () => {
    const casa = await criarPasta('Casa');
    const laco = await criarLaco({ texto: 'Regar' }, false);
    expect(laco.pastaId).toBeNull();
    const movido = await atualizarLaco({ id: laco.id, pastaId: casa.id });
    expect(movido.pastaId).toBe(casa.id);
    const editado = await atualizarLaco({ id: laco.id, texto: 'Regar as plantas' });
    expect(editado.pastaId).toBe(casa.id);
  });
});

describe('pastasService · web com conta', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('sem a conta aberta devolve lista vazia e recusa criar', async () => {
    vi.doMock('./plataforma', () => ({ emWeb: () => true }));
    vi.doMock('./pastasContaService', () => ({ pastasContaAtiva: () => false }));
    const servico = await import('./pastasService');
    await expect(servico.listarPastas()).resolves.toEqual([]);
    await expect(servico.criarPasta('Casa')).rejects.toThrow(MENSAGEM_CONTA_FECHADA);
    vi.doUnmock('./plataforma');
    vi.doUnmock('./pastasContaService');
  });

  it('com a conta aberta valida o nome e grava na conta', async () => {
    const criarPastaConta = vi.fn((nome: string) => ({ id: 'p2', nome, createdAt: 'x', updatedAt: 'x' }));
    vi.doMock('./plataforma', () => ({ emWeb: () => true }));
    vi.doMock('./pastasContaService', () => ({
      pastasContaAtiva: () => true,
      listarPastasConta: async () => [{ id: 'p1', nome: 'Casa', createdAt: 'x', updatedAt: 'x' }],
      criarPastaConta,
    }));
    const servico = await import('./pastasService');
    await expect(servico.criarPasta('casa')).rejects.toThrow('Já existe uma pasta com esse nome.');
    await expect(servico.criarPasta('  Mercado ')).resolves.toMatchObject({ id: 'p2', nome: 'Mercado' });
    expect(criarPastaConta).toHaveBeenCalledWith('Mercado');
    vi.doUnmock('./plataforma');
    vi.doUnmock('./pastasContaService');
  });
});

describe('filtrarPorPasta', () => {
  const lacos = [
    { id: 'a', pastaId: 'p1' },
    { id: 'b', pastaId: null },
    { id: 'c', pastaId: 'morta' },
    { id: 'd' },
  ];
  const vivos = new Set(['p1']);

  it('Todas devolve tudo', () => {
    expect(filtrarPorPasta(lacos, FILTRO_TODAS, vivos)).toHaveLength(4);
  });

  it('Sem pasta inclui ausente, null e pasta que não existe mais', () => {
    expect(filtrarPorPasta(lacos, { tipo: 'sem-pasta' }, vivos).map((l) => l.id)).toEqual(['b', 'c', 'd']);
  });

  it('pasta pelo id', () => {
    expect(filtrarPorPasta(lacos, { tipo: 'pasta', id: 'p1' }, vivos).map((l) => l.id)).toEqual(['a']);
  });
});
