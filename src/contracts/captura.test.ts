import { describe, expect, it } from 'vitest';
import { CANAL_CAPTURA_ANDROID, montarCapturas } from './captura';

describe('montarCapturas', () => {
  it('cria um laço por imagem com a tag do comentário fora do texto', () => {
    const lacos = montarCapturas({ titulo: null, texto: null, url: null, imagensCount: 3, comentario: '#mercado leite' });
    expect(lacos).toHaveLength(3);
    for (const laco of lacos) {
      expect(laco.tags).toEqual(['mercado']);
      expect(laco.texto).toBe('leite');
      expect(laco.estado).toBe('entrada');
      expect(laco.canalOrigem).toBe(CANAL_CAPTURA_ANDROID);
    }
  });

  it('link puro não repete a URL que veio no texto e no campo url', () => {
    const url = 'https://exemplo.com/receita';
    const [laco, ...resto] = montarCapturas({ titulo: 'Receita', texto: url, url, imagensCount: 0, comentario: null });
    expect(resto).toHaveLength(0);
    expect(laco.titulo).toBe('Receita');
    expect(laco.texto).toBe(url);
  });

  it('acrescenta a URL quando o texto compartilhado não a traz', () => {
    const [laco] = montarCapturas({ titulo: null, texto: 'Olha isso', url: 'https://a.com', imagensCount: 0, comentario: 'ver depois' });
    expect(laco.texto).toBe('ver depois\n\nOlha isso\n\nhttps://a.com');
    expect(laco.titulo).toBe('ver depois');
  });

  it('texto puro vira um laço só, sem tags', () => {
    const lacos = montarCapturas({ titulo: null, texto: 'Comprar pilhas', url: null, imagensCount: 0, comentario: '' });
    expect(lacos).toHaveLength(1);
    expect(lacos[0].texto).toBe('Comprar pilhas');
    expect(lacos[0].tags).toEqual([]);
  });

  it('soma as tags escolhidas às hashtags do comentário sem repetir e com teto de 5', () => {
    const lacos = montarCapturas({
      titulo: null,
      texto: null,
      url: null,
      imagensCount: 2,
      comentario: 'leite #Mercado #casa #feira #urgente',
      tags: ['mercado', 'compras', 'sabado'],
    });
    expect(lacos).toHaveLength(2);
    for (const laco of lacos) {
      expect(laco.tags).toEqual(['mercado', 'compras', 'sabado', 'casa', 'feira']);
      expect(laco.texto).toBe('leite');
    }
  });

  it('aceita registro antigo sem o campo de tags', () => {
    const [laco] = montarCapturas({ titulo: null, texto: 'pão', url: null, imagensCount: 0, comentario: '#padaria', tags: null });
    expect(laco.tags).toEqual(['padaria']);
  });
});
