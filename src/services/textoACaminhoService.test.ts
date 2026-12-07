import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Laco } from '../contracts/laco';
import {
  aplicarEntrada,
  CHAVE_TEXTO_A_CAMINHO,
  juntarTexto,
  listarVinculos,
  observarVinculos,
  reiniciarCacheVinculos,
  TEXTO_PROVISORIO,
  vincular,
  type DependenciasAplicar,
} from './textoACaminhoService';

function laco(parcial: Partial<Laco>): Laco {
  return { id: 'l1', modo: 'texto', texto: '', itens: [], ...parcial } as Laco;
}

function deps(lacoAtual: Laco | undefined, atualizar = vi.fn(async () => undefined)): DependenciasAplicar & { apagar: ReturnType<typeof vi.fn> } {
  const apagar = vi.fn(async () => undefined);
  return { lerLaco: () => lacoAtual, atualizar, apagarEntrada: apagar, apagar, novoId: () => 'novo' };
}

beforeEach(() => {
  localStorage.removeItem(CHAVE_TEXTO_A_CAMINHO);
  reiniciarCacheVinculos();
});

describe('vínculo transcrição para laço', () => {
  it('persiste na chave versionada e sobrevive a reabrir o app', () => {
    const ouvinte = vi.fn();
    const soltar = observarVinculos(ouvinte);
    vincular('e1', 'l1');
    soltar();
    expect(ouvinte).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(CHAVE_TEXTO_A_CAMINHO) ?? '[]')).toEqual([{ entradaId: 'e1', lacoId: 'l1', erro: null }]);
    reiniciarCacheVinculos();
    expect(listarVinculos()).toEqual([{ entradaId: 'e1', lacoId: 'l1', erro: null }]);
  });

  it('armazenamento estragado vira lista vazia', () => {
    localStorage.setItem(CHAVE_TEXTO_A_CAMINHO, '{quebrado');
    expect(listarVinculos()).toEqual([]);
  });
});

describe('juntar texto', () => {
  it('acrescenta ao fim sem apagar o que a pessoa escreveu', () => {
    expect(juntarTexto('levar o carro', 'na oficina às 9')).toBe('levar o carro\n\nna oficina às 9');
  });
  it('troca o provisório pelo texto que chegou', () => {
    expect(juntarTexto(TEXTO_PROVISORIO, 'comprar pão')).toBe('comprar pão');
    expect(juntarTexto('', 'comprar pão')).toBe('comprar pão');
  });
});

describe('aplicar a entrada ao laço', () => {
  it('pronta: acrescenta o texto, solta o vínculo e apaga a entrada', async () => {
    vincular('e1', 'l1');
    const d = deps(laco({ texto: 'reunião' }));
    await aplicarEntrada(listarVinculos()[0], { status: 'pronta', texto: 'com o João', erro: null }, d);
    expect(d.atualizar).toHaveBeenCalledWith({ id: 'l1', texto: 'reunião\n\ncom o João' });
    expect(listarVinculos()).toEqual([]);
    expect(d.apagar).toHaveBeenCalledWith('e1');
  });

  it('pronta num checklist vira item novo', async () => {
    vincular('e1', 'l1');
    const d = deps(laco({ modo: 'checklist', itens: [{ id: 'a', texto: 'leite', concluido: false }] }));
    await aplicarEntrada(listarVinculos()[0], { status: 'pronta', texto: 'ovos', erro: null }, d);
    expect(d.atualizar).toHaveBeenCalledWith(
      expect.objectContaining({ itens: [{ id: 'a', texto: 'leite', concluido: false }, { id: 'novo', texto: 'ovos', concluido: false }] }),
    );
  });

  it('erro: marca o motivo e mantém o vínculo para tentar de novo ou desistir', async () => {
    vincular('e1', 'l1');
    const d = deps(laco({}));
    await aplicarEntrada(listarVinculos()[0], { status: 'erro', texto: null, erro: 'Áudio sem fala.' }, d);
    expect(listarVinculos()).toEqual([{ entradaId: 'e1', lacoId: 'l1', erro: 'Áudio sem fala.' }]);
    expect(d.atualizar).not.toHaveBeenCalled();
  });

  it('falha ao salvar mantém a entrada na fila e avisa', async () => {
    vincular('e1', 'l1');
    const d = deps(laco({}), vi.fn(async () => { throw new Error('disco'); }));
    await aplicarEntrada(listarVinculos()[0], { status: 'pronta', texto: 'x', erro: null }, d);
    expect(listarVinculos()[0].erro).toMatch(/não deu para salvar/);
    expect(d.apagar).not.toHaveBeenCalled();
  });

  it('laço apagado no caminho: solta o vínculo sem escrever', async () => {
    vincular('e1', 'l1');
    const d = deps(undefined);
    await aplicarEntrada(listarVinculos()[0], { status: 'pronta', texto: 'x', erro: null }, d);
    expect(d.atualizar).not.toHaveBeenCalled();
    expect(listarVinculos()).toEqual([]);
  });
});
