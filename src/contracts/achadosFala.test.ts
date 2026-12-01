import { describe, expect, it } from 'vitest';
import { aplicarFala, desfazerAchado, rotuloAchado, type CamposFala } from './achadosFala';
import { interpretarFala } from './interpretarVoz';

let seq = 0;
const novoId = () => `id-${++seq}`;
const REF = new Date(2026, 11, 1, 10, 0);
const vazio = (): CamposFala => ({
  modo: 'texto',
  texto: '',
  itens: [{ id: 'v', texto: '', concluido: false }],
  lembrarEm: null,
  tags: [],
});

describe('aplicarFala e desfazerAchado', () => {
  it('data preenche lembrarEm e o desfazer devolve o trecho ao texto', () => {
    const { campos, aplicados } = aplicarFala(vazio(), interpretarFala('ligar pro banco amanhã às 9', REF), novoId);
    expect(campos.lembrarEm).not.toBeNull();
    expect(campos.texto).not.toMatch(/amanhã/);
    const data = aplicados.find((a) => a.tipo === 'data')!;
    expect(rotuloAchado(data)).toMatch(/9/);
    const desfeito = desfazerAchado(campos, data, novoId);
    expect(desfeito.lembrarEm).toBeNull();
    expect(desfeito.texto).toContain(data.trecho);
  });

  it('data não substitui a que o laço já tem e o trecho fica no texto', () => {
    const atual = { ...vazio(), lembrarEm: '2026-12-10T12:00:00.000Z' };
    const { campos, aplicados } = aplicarFala(atual, interpretarFala('ligar amanhã às 9', REF), novoId);
    expect(campos.lembrarEm).toBe('2026-12-10T12:00:00.000Z');
    expect(aplicados.some((a) => a.tipo === 'data')).toBe(false);
    expect(campos.texto).toMatch(/amanhã/);
  });

  it('tag soma às existentes e o desfazer tira só ela', () => {
    const atual = { ...vazio(), tags: ['casa'] };
    const { campos, aplicados } = aplicarFala(atual, interpretarFala('comprar pão tag mercado', REF), novoId);
    expect(campos.tags).toEqual(['casa', 'mercado']);
    const tag = aplicados.find((a) => a.tipo === 'tag')!;
    expect(rotuloAchado(tag)).toBe('#mercado');
    const desfeito = desfazerAchado(campos, tag, novoId);
    expect(desfeito.tags).toEqual(['casa']);
    expect(desfeito.texto).toContain(tag.trecho);
  });

  it('lista em laço vazio vira checklist e o desfazer volta para texto', () => {
    const { campos, aplicados } = aplicarFala(vazio(), interpretarFala('lista: pão, leite, ovos', REF), novoId);
    expect(campos.modo).toBe('checklist');
    expect(campos.itens.map((i) => i.texto)).toEqual(['pão', 'leite', 'ovos']);
    const lista = aplicados.find((a) => a.tipo === 'lista')!;
    expect(rotuloAchado(lista)).toBe('lista com 3 itens');
    const desfeito = desfazerAchado(campos, lista, novoId);
    expect(desfeito.modo).toBe('texto');
    expect(desfeito.texto).toContain(lista.trecho);
  });

  it('lista em laço com texto acrescenta linhas e o desfazer tira as linhas', () => {
    const atual = { ...vazio(), texto: 'mercado' };
    const { campos, aplicados } = aplicarFala(atual, interpretarFala('lista: pão, leite', REF), novoId);
    expect(campos.modo).toBe('texto');
    expect(campos.texto).toBe('mercado\npão\nleite');
    const desfeito = desfazerAchado(campos, aplicados[0], novoId);
    expect(desfeito.texto.startsWith('mercado')).toBe(true);
    expect(desfeito.texto).not.toContain('pão\nleite');
    expect(desfeito.texto).toContain(aplicados[0].trecho);
  });

  it('lista em checklist acrescenta itens e o desfazer tira só eles', () => {
    const atual: CamposFala = { ...vazio(), modo: 'checklist', itens: [{ id: 'a', texto: 'arroz', concluido: false }] };
    const { campos, aplicados } = aplicarFala(atual, interpretarFala('lista: pão, leite', REF), novoId);
    expect(campos.itens.map((i) => i.texto)).toEqual(['arroz', 'pão', 'leite']);
    const desfeito = desfazerAchado(campos, aplicados[0], novoId);
    expect(desfeito.itens.map((i) => i.texto)[0]).toBe('arroz');
    expect(desfeito.itens.map((i) => i.texto)).not.toContain('leite');
  });
});
