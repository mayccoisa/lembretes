import { describe, expect, it } from 'vitest';
import {
  extrairHashtags,
  extrairTagsDoLaco,
  filtrarPorTag,
  lerTagsJson,
  mesmaTag,
  normalizarListaTags,
  planejarRemocaoTag,
  planejarRenomeTag,
  sugerirTags,
  tagsEmUso,
} from './tags';
import { filtrarPorBusca } from '../services/lacosService';
import type { Laco } from './laco';

describe('normalização', () => {
  it('deixa minúscula, sem espaço, corta em 24 e compara sem acento', () => {
    expect(normalizarListaTags(['Mercado', ' #Casa Nova ', 'x'.repeat(30)])).toEqual([
      'mercado',
      'casanova',
      'x'.repeat(24),
    ]);
    expect(mesmaTag('Mércado', 'mercado')).toBe(true);
  });

  it('descarta repetida (mesmo com acento), vazia e passa de 5', () => {
    expect(normalizarListaTags(['mercado', 'mércado', '', '#', 'a', 'b', 'c', 'd', 'e'])).toEqual([
      'mercado',
      'a',
      'b',
      'c',
      'd',
    ]);
  });

  it('lê tags_json antigo ou quebrado sem lançar', () => {
    expect(lerTagsJson(null)).toEqual([]);
    expect(lerTagsJson('não é json')).toEqual([]);
    expect(lerTagsJson('["Casa", 3]')).toEqual(['casa']);
  });
});

describe('extração de #tag', () => {
  it('tira a hashtag do texto e devolve a tag', () => {
    expect(extrairHashtags('Comprar pão #mercado amanhã')).toEqual({
      texto: 'Comprar pão amanhã',
      tags: ['mercado'],
    });
  });

  it('não pega # dentro de URL', () => {
    const texto = 'Ver https://site.com/pagina#secao e www.x.com/#/rota #trabalho';
    expect(extrairHashtags(texto)).toEqual({
      texto: 'Ver https://site.com/pagina#secao e www.x.com/#/rota',
      tags: ['trabalho'],
    });
  });

  it('"#1" e "C#" não viram tag', () => {
    expect(extrairHashtags('Tarefa #1 em C#')).toEqual({ texto: 'Tarefa #1 em C#', tags: [] });
  });

  it('junta título, texto e tags já existentes até 5', () => {
    const saida = extrairTagsDoLaco({
      titulo: '#Casa Pagar luz',
      texto: 'linha um #a #b\nlinha dois #c #d #e',
      tags: ['casa'],
    });
    expect(saida.titulo).toBe('Pagar luz');
    expect(saida.texto).toBe('linha um\nlinha dois');
    expect(saida.tags).toEqual(['casa', 'a', 'b', 'c', 'd']);
  });
});

function laco(id: string, tags: string[], titulo = ''): Laco {
  return {
    id, titulo, modo: 'texto', texto: '', itens: [], corFita: 'carmim', imagemUrl: null, imagemNome: null,
    fixado: false, ordem: null, tags, lembrarEm: null, notificadoEm: null, recorrencia: null,
    intervaloRecorrencia: 1, ocultoAte: null, chaveExterna: null, canalOrigem: null, estado: 'ativo',
    desfeitoEm: null, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null, syncVersion: 1,
  };
}

describe('filtro e busca', () => {
  const lacos = [laco('1', ['mercado']), laco('2', ['casa', 'mercado']), laco('3', [], 'mercado central')];

  it('filtra por uma tag, ignorando acento', () => {
    expect(filtrarPorTag(lacos, 'Mércado').map((l) => l.id)).toEqual(['1', '2']);
    expect(filtrarPorTag(lacos, null)).toHaveLength(3);
  });

  it('busca encontra por tag, com ou sem #', () => {
    expect(filtrarPorBusca(lacos, '#casa').map((l) => l.id)).toEqual(['2']);
    expect(filtrarPorBusca(lacos, 'merc').map((l) => l.id)).toEqual(['1', '2', '3']);
  });

  it('lista tags em uso da mais usada para a menos usada', () => {
    expect(tagsEmUso(lacos)).toEqual(['mercado', 'casa']);
  });

  it('sugere as existentes que começam com o termo, fora as escolhidas', () => {
    expect(sugerirTags(['mercado', 'casa', 'supermercado'], 'merc', [])).toEqual(['mercado', 'supermercado']);
    expect(sugerirTags(['mercado', 'casa'], '', ['casa'])).toEqual(['mercado']);
  });
});

describe('gerenciar tags', () => {
  it('renomeia em todos os laços', () => {
    const lacos = [laco('1', ['mercado']), laco('2', ['casa'])];
    expect(planejarRenomeTag(lacos, 'mercado', 'Feira')).toEqual([{ id: '1', tags: ['feira'] }]);
  });

  it('funde quando o nome novo já existe no laço', () => {
    const lacos = [laco('1', ['mercado', 'feira']), laco('2', ['mercado'])];
    expect(planejarRenomeTag(lacos, 'mercado', 'feira')).toEqual([
      { id: '1', tags: ['feira'] },
      { id: '2', tags: ['feira'] },
    ]);
  });

  it('nome vazio não muda nada', () => {
    expect(planejarRenomeTag([laco('1', ['mercado'])], 'mercado', ' # ')).toEqual([]);
  });

  it('apaga de todos os laços', () => {
    const lacos = [laco('1', ['mercado', 'casa']), laco('2', ['casa']), laco('3', [])];
    expect(planejarRemocaoTag(lacos, 'Casa')).toEqual([
      { id: '1', tags: ['mercado'] },
      { id: '2', tags: [] },
    ]);
  });
});
