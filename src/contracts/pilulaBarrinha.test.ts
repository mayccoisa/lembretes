import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  LARGURA_BARRINHA,
  normalizarAparencia,
  pilulaDaBarrinha,
  rotuloTotalBarrinha,
  tamanhoJanelaAtalho,
} from './pilulaBarrinha';

describe('pilulaDaBarrinha', () => {
  it('mostra o número de hoje', () => {
    expect(pilulaDaBarrinha(3, 0)).toEqual({ tom: 'hoje', numero: 3, texto: 'hoje' });
  });
  it('atrasado substitui o hoje', () => {
    expect(pilulaDaBarrinha(3, 2)).toEqual({ tom: 'atrasados', numero: 2, texto: 'atrasados' });
  });
  it('um atrasado fica no singular', () => {
    expect(pilulaDaBarrinha(0, 1).texto).toBe('atrasado');
  });
  it('sem nada do dia diz nada hoje, sem número', () => {
    expect(pilulaDaBarrinha(0, 0)).toEqual({ tom: 'nada', numero: null, texto: 'nada hoje' });
  });
  it('valor negativo ou inválido conta como zero', () => {
    expect(pilulaDaBarrinha(-1, Number.NaN).tom).toBe('nada');
  });
});

describe('total da barrinha', () => {
  it('rótulo acessível por extenso, com singular', () => {
    expect(rotuloTotalBarrinha(40)).toBe('40 laços ativos');
    expect(rotuloTotalBarrinha(1)).toBe('1 laço ativo');
    expect(rotuloTotalBarrinha(Number.NaN)).toBe('0 laços ativos');
  });
});

describe('aparência do atalho', () => {
  it('padrão é a barrinha', () => {
    expect(normalizarAparencia(undefined)).toBe('barrinha');
    expect(normalizarAparencia('circulo')).toBe('circulo');
  });
  it('tamanho da janela por aparência', () => {
    expect(tamanhoJanelaAtalho('barrinha')).toEqual({ largura: 228, altura: 48 });
    expect(tamanhoJanelaAtalho('circulo')).toEqual({ largura: 52, altura: 52 });
  });
  it('a barrinha cabe o pior caso medido no Windows com folga', () => {
    // Medido no componente real em Segoe UI: "99 atrasados" e total 999 pedem 216px; "nada hoje" e 999, 198px.
    expect(LARGURA_BARRINHA).toBeGreaterThanOrEqual(216 + 8);
    expect(LARGURA_BARRINHA).toBeLessThanOrEqual(tamanhoJanelaAtalho('barrinha').largura);
  });
  it('janela nativa no Rust e no tauri.conf.json espelha o contrato', () => {
    const { largura, altura } = tamanhoJanelaAtalho('barrinha');
    const rust = readFileSync('src-tauri/src/lib.rs', 'utf8');
    const corpo = rust.slice(rust.indexOf('fn tamanho_widget'), rust.indexOf('fn aplicar_tamanho_widget'));
    expect(corpo).toContain(`(${largura}.0, ${altura}.0)`);
    const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as {
      app: { windows: Array<{ label: string; width: number; height: number }> };
    };
    const widget = conf.app.windows.find((j) => j.label === 'widget');
    expect(widget).toMatchObject({ width: largura, height: altura });
  });
});
