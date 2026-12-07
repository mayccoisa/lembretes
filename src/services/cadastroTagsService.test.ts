import { beforeEach, describe, expect, it } from 'vitest';
import {
  apagarTagCadastro,
  CHAVE_CADASTRO_TAGS,
  listarCadastroTags,
  renomearTagCadastro,
  resetarCadastroLocalParaTeste,
  salvarTagCadastro,
} from './cadastroTagsService';

describe('cadastroTagsService no armazenamento local', () => {
  beforeEach(() => resetarCadastroLocalParaTeste());

  it('cria tag vazia, troca o ícone e lista só as vivas', async () => {
    await salvarTagCadastro('#Viagem', null);
    await salvarTagCadastro('viagem', 'viagem');
    await salvarTagCadastro('casa', 'icone-que-nao-existe');
    const lista = await listarCadastroTags();
    expect(lista.map((tag) => [tag.nome, tag.icone])).toEqual([
      ['viagem', 'viagem'],
      ['casa', null],
    ]);
    expect(localStorage.getItem(CHAVE_CADASTRO_TAGS)).toContain('viagem');
  });

  it('recusa nome vazio', async () => {
    await expect(salvarTagCadastro('  ', null)).rejects.toThrow('Escreva o nome da tag.');
  });

  it('renomeia com fusão e apaga com soft delete', async () => {
    await salvarTagCadastro('feira', 'sacola');
    await salvarTagCadastro('mercado', null);
    await renomearTagCadastro('feira', 'mercado');
    expect((await listarCadastroTags()).map((tag) => [tag.nome, tag.icone])).toEqual([['mercado', 'sacola']]);
    await apagarTagCadastro('Mercado');
    expect(await listarCadastroTags()).toEqual([]);
    const bruto = JSON.parse(localStorage.getItem(CHAVE_CADASTRO_TAGS) ?? '[]') as Array<{ deletedAt: string | null }>;
    expect(bruto.every((tag) => tag.deletedAt)).toBe(true);
  });

  it('ignora conteúdo corrompido no localStorage', async () => {
    localStorage.setItem(CHAVE_CADASTRO_TAGS, '{quebrado');
    expect(await listarCadastroTags()).toEqual([]);
  });
});
