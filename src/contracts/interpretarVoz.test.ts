import { describe, expect, it } from 'vitest';
import { interpretarFala, mesmaTag, normalizarTag } from './interpretarVoz';

// Terça, 1 de dezembro de 2026, 10h no fuso local.
const ref = new Date(2026, 11, 1, 10, 0, 0, 0);
const quando = (ano: number, mes: number, dia: number, h: number, min = 0) =>
  new Date(ano, mes, dia, h, min, 0, 0).toISOString();
const data = (texto: string, referencia = ref) => interpretarFala(texto, referencia).lembrarEm;

describe('data e hora', () => {
  it('amanhã às 9 com o texto limpo e o trecho guardado', () => {
    const r = interpretarFala('Ligar pro dentista amanhã às 9', ref);
    expect(r.lembrarEm).toBe(quando(2026, 11, 2, 9));
    expect(r.texto).toBe('Ligar pro dentista');
    expect(r.achados).toEqual([{ tipo: 'data', trecho: 'amanhã às 9', lembrarEm: quando(2026, 11, 2, 9) }]);
  });

  it('hoje às 15h', () => expect(data('Pagar conta hoje às 15h')).toBe(quando(2026, 11, 1, 15)));

  it('hoje 15:30 sem "às"', () => {
    const r = interpretarFala('hoje 15:30 reunião', ref);
    expect(r.lembrarEm).toBe(quando(2026, 11, 1, 15, 30));
    expect(r.texto).toBe('reunião');
  });

  it('hoje 15h30', () => expect(data('hoje 15h30')).toBe(quando(2026, 11, 1, 15, 30)));
  it('amanhã de manhã vale 9h', () => expect(data('amanhã de manhã comprar pão')).toBe(quando(2026, 11, 2, 9)));

  it('à tarde sozinho vale 14h de hoje', () => {
    const r = interpretarFala('Buscar as crianças à tarde', ref);
    expect(r.lembrarEm).toBe(quando(2026, 11, 1, 14));
    expect(r.texto).toBe('Buscar as crianças');
  });

  it('hoje à noite vale 19h', () => expect(data('hoje à noite')).toBe(quando(2026, 11, 1, 19)));
  it('depois de amanhã vale 9h', () => expect(data('regar as plantas depois de amanhã')).toBe(quando(2026, 11, 3, 9)));
  it('segunda às 10', () => expect(data('segunda às 10')).toBe(quando(2026, 11, 7, 10)));
  it('segunda-feira às 8', () => expect(data('segunda-feira às 8')).toBe(quando(2026, 11, 7, 8)));
  it('na sexta sem hora vale 9h', () => expect(data('na sexta pagar boleto')).toBe(quando(2026, 11, 4, 9)));
  it('na próxima segunda', () => expect(data('na próxima segunda')).toBe(quando(2026, 11, 7, 9)));
  it('hora antes do dia: às 10 na quinta', () => expect(data('às 10 na quinta')).toBe(quando(2026, 11, 3, 10)));

  it('mesmo dia da semana: hoje se ainda vem, senão a semana seguinte', () => {
    expect(data('terça às 11')).toBe(quando(2026, 11, 1, 11));
    expect(data('terça às 9')).toBe(quando(2026, 11, 8, 9));
  });

  it('dia 5 vai para o próximo dia 5', () => expect(data('dia 5')).toBe(quando(2026, 11, 5, 9)));
  it('dia 1 já passou e vai para janeiro', () => expect(data('dia 1')).toBe(quando(2027, 0, 1, 9)));
  it('dia 5 de dezembro', () => expect(data('dia 5 de dezembro às 14h')).toBe(quando(2026, 11, 5, 14)));
  it('dia 1 de dezembro já passou e vai para o ano seguinte', () =>
    expect(data('dia 1 de dezembro')).toBe(quando(2027, 11, 1, 9)));

  it('dia 31 pula o mês que não tem 31', () => {
    expect(data('dia 31', new Date(2026, 10, 10, 8))).toBe(quando(2026, 11, 31, 9));
  });

  it('dia 30 de fevereiro não existe e não vira data', () => expect(data('dia 30 de fevereiro')).toBeNull());

  it('daqui a minutos, horas e dias', () => {
    expect(data('daqui a 20 minutos')).toBe(new Date(ref.getTime() + 20 * 60_000).toISOString());
    expect(data('daqui a 2 horas')).toBe(new Date(ref.getTime() + 2 * 3_600_000).toISOString());
    expect(data('daqui a 3 dias')).toBe(quando(2026, 11, 4, 9));
    expect(data('daqui a meia hora')).toBe(new Date(ref.getTime() + 30 * 60_000).toISOString());
    expect(data('daqui a duas horas')).toBe(new Date(ref.getTime() + 2 * 3_600_000).toISOString());
  });

  it('hora de hoje que já passou vai para amanhã', () => {
    expect(data('hoje às 8h')).toBe(quando(2026, 11, 2, 8));
    expect(data('às 03:00')).toBe(quando(2026, 11, 2, 3));
  });

  it('hora de 1 a 5 sem período é à tarde', () => expect(data('às 3')).toBe(quando(2026, 11, 1, 15)));
});

describe('números por extenso do whisper', () => {
  it('às nove já passou hoje e vai para amanhã', () => expect(data('Às nove.')).toBe(quando(2026, 11, 2, 9)));
  it('às três da tarde', () => expect(data('Ligar às três da tarde')).toBe(quando(2026, 11, 1, 15)));
  it('às onze da noite', () => expect(data('às onze da noite')).toBe(quando(2026, 11, 1, 23)));
  it('à uma da tarde', () => expect(data('à uma da tarde')).toBe(quando(2026, 11, 1, 13)));
  it('amanhã ao meio-dia', () => expect(data('Amanhã ao meio-dia')).toBe(quando(2026, 11, 2, 12)));
  it('amanhã às 9 e meia', () => expect(data('amanhã às 9 e meia')).toBe(quando(2026, 11, 2, 9, 30)));
  it('Amanhã às dez horas com maiúscula e ponto', () =>
    expect(data('AMANHÃ ÀS DEZ HORAS.')).toBe(quando(2026, 11, 2, 10)));
});

describe('viradas de calendário', () => {
  it('virada de mês: amanhã no dia 30 de novembro', () => {
    expect(data('amanhã às 8', new Date(2026, 10, 30, 20))).toBe(quando(2026, 11, 1, 8));
  });

  it('domingo para segunda', () => {
    const domingo = new Date(2026, 10, 29, 18);
    expect(data('segunda às 10', domingo)).toBe(quando(2026, 10, 30, 10));
    expect(data('amanhã', domingo)).toBe(quando(2026, 10, 30, 9));
  });

  it('virada de ano', () => expect(data('amanhã', new Date(2026, 11, 31, 22))).toBe(quando(2027, 0, 1, 9)));
});

describe('falsos positivos', () => {
  it('hoje sozinho no meio da frase não vira lembrete', () => {
    const r = interpretarFala('hoje eu fui ao mercado', ref);
    expect(r.lembrarEm).toBeNull();
    expect(r.texto).toBe('hoje eu fui ao mercado');
    expect(r.achados).toEqual([]);
  });

  it('artigo "as" antes de número não é hora', () => expect(data('comprar as 3 camisas')).toBeNull());
  it('número solto não é hora', () => expect(data('pagar 10 reais')).toBeNull());
  it('dia da semana sem artigo nem hora não vira data', () => expect(data('sexta série da escola')).toBeNull());

  it('"fazer a lista do mercado" não vira lista', () => {
    const r = interpretarFala('fazer a lista do mercado', ref);
    expect(r.itens).toEqual([]);
    expect(r.texto).toBe('fazer a lista do mercado');
  });

  it('"a tag do produto" não vira tag', () => expect(interpretarFala('ver a tag do produto', ref).tags).toEqual([]));
  it('texto vazio', () =>
    expect(interpretarFala('', ref)).toEqual({ texto: '', lembrarEm: null, tags: [], itens: [], achados: [] }));
});

describe('tags', () => {
  it('tag falada', () => {
    const r = interpretarFala('comprar pão tag mercado', ref);
    expect(r.tags).toEqual(['mercado']);
    expect(r.texto).toBe('comprar pão');
    expect(r.achados).toEqual([{ tipo: 'tag', trecho: 'tag mercado', tag: 'mercado' }]);
  });

  it('hashtag falada com maiúscula e ponto', () => expect(interpretarFala('Hashtag Mercado.', ref).tags).toEqual(['mercado']));
  it('cerquilha e repetição sem duplicar', () => expect(interpretarFala('#Feira e #feira', ref).tags).toEqual(['feira']));
  it('mantém o acento e compara sem ele', () => {
    expect(interpretarFala('tag Açougue', ref).tags).toEqual(['açougue']);
    expect(mesmaTag('Açougue', 'acougue')).toBe(true);
    expect(mesmaTag('feira', 'mercado')).toBe(false);
  });

  it('normalizarTag', () => {
    expect(normalizarTag('  #Super Mercado! ')).toBe('supermercado');
    expect(normalizarTag('a'.repeat(30))).toHaveLength(24);
  });
});

describe('lista', () => {
  it('lista com dois pontos e " e " final', () => {
    const r = interpretarFala('lista: pão, leite e ovos', ref);
    expect(r.itens).toEqual(['pão', 'leite', 'ovos']);
    expect(r.texto).toBe('');
    expect(r.achados).toEqual([{ tipo: 'lista', trecho: 'lista: pão, leite e ovos', itens: ['pão', 'leite', 'ovos'] }]);
  });

  it('lista sem dois pontos, com vírgula e ponto final', () =>
    expect(interpretarFala('Lista pão, leite, ovos.', ref).itens).toEqual(['pão', 'leite', 'ovos']));

  it('lista de compras com ponto e vírgula', () =>
    expect(interpretarFala('lista de compras: arroz; feijão', ref).itens).toEqual(['arroz', 'feijão']));

  it('lista para na frase seguinte', () => {
    const r = interpretarFala('Lista: pão e leite. Passar no banco', ref);
    expect(r.itens).toEqual(['pão', 'leite']);
    expect(r.texto).toBe('Passar no banco');
  });
});

describe('tudo junto', () => {
  it('data, tag e lista na mesma fala', () => {
    const r = interpretarFala('Amanhã às 9, mercado #casa lista: pão, leite e ovos', ref);
    expect(r.lembrarEm).toBe(quando(2026, 11, 2, 9));
    expect(r.tags).toEqual(['casa']);
    expect(r.itens).toEqual(['pão', 'leite', 'ovos']);
    expect(r.texto).toBe('Mercado');
    expect(r.achados.map((a) => a.tipo)).toEqual(['data', 'tag', 'lista']);
  });

  it('pontuação do whisper sobra no lugar certo', () => {
    const r = interpretarFala('Lembrar de ligar pra mãe amanhã às 9.', ref);
    expect(r.texto).toBe('Lembrar de ligar pra mãe.');
  });

  it('só a primeira data vale', () => {
    const r = interpretarFala('amanhã às 9 e depois na sexta', ref);
    expect(r.lembrarEm).toBe(quando(2026, 11, 2, 9));
    expect(r.texto).toBe('e depois na sexta');
  });
});
