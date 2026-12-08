import 'fake-indexeddb/auto';
import { Blob as BlobNode } from 'node:buffer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AVISO_RASCUNHO_NA_ENTRADA, LIMITE_RASCUNHOS, NOTA_AUDIO_SEM_TRANSCRICAO } from '../contracts/rascunho';
import { TEXTO_PROVISORIO } from '../contracts/textoACaminho';
import type { NovoLacoInput } from '../contracts/laco';
import { listarRascunhos } from '../services/rascunhosService';
import {
  apagarRascunho,
  guardarRascunho,
  lerEstadoRascunhos,
  mostrarRascunho,
  reiniciarLojaRascunhos,
} from './useRascunhos';

const criados: NovoLacoInput[] = [];
const vinculos: Array<[string, string]> = [];
let entradaDoAudio: string | null = null;

function portasFalsas(dono: string) {
  return {
    observarDono: (aoMudar: (d: string) => void) => {
      aoMudar(dono);
      return () => undefined;
    },
    criarNaEntrada: async (input: NovoLacoInput) => {
      criados.push(input);
      return { id: `laco-${criados.length}` };
    },
    enviarAudio: async () => entradaDoAudio,
    vincular: (entradaId: string, lacoId: string) => {
      vinculos.push([entradaId, lacoId]);
    },
  };
}

const texto = (t: string): NovoLacoInput => ({ modo: 'texto', texto: t, titulo: '' });
const audio = () => ({ audio: new Blob(['som'], { type: 'audio/webm' }), segundos: 7, extensao: 'webm' as const });

async function limparBanco(dono: string) {
  for (const r of await listarRascunhos(dono)) await apagarRascunho(r.id);
}

beforeEach(async () => {
  criados.length = 0;
  vinculos.length = 0;
  entradaDoAudio = null;
  vi.useRealTimers();
  reiniciarLojaRascunhos(portasFalsas('u1'));
  await limparBanco('u1');
  reiniciarLojaRascunhos(portasFalsas('u1'));
});

// Dez escritas no mesmo milissegundo empatam no atualizadoEm: o relógio anda um passo por guarda.
let relogio = Date.parse('2026-12-01T10:00:00Z');
async function guardarEmSequencia(campos: NovoLacoInput, comAudio = false) {
  relogio += 60_000;
  vi.useFakeTimers({ toFake: ['Date'], now: relogio });
  try {
    return await guardarRascunho({ campos, audio: comAudio ? audio() : null });
  } finally {
    vi.useRealTimers();
  }
}

describe('rascunhos de lembrete', () => {
  it('grava no IndexedDB por conta e lista o mais recente primeiro', async () => {
    await guardarEmSequencia(texto('primeiro'));
    await guardarEmSequencia(texto('segundo'));
    expect(lerEstadoRascunhos().lista.map((r) => r.campos.texto)).toEqual(['segundo', 'primeiro']);
    expect(await listarRascunhos('u1')).toHaveLength(2);
    expect(await listarRascunhos('outra-conta')).toHaveLength(0);
  });

  it('guarda o áudio (Blob) junto dos campos', async () => {
    // O Blob do jsdom não sobrevive ao clone do IndexedDB falso; o do Node sim, como o do navegador.
    const som = { audio: new BlobNode(['som'], { type: 'audio/webm' }) as unknown as Blob, segundos: 7, extensao: 'webm' as const };
    const r = await guardarRascunho({ campos: texto('com voz'), audio: som });
    const [lido] = await listarRascunhos('u1');
    expect(lido.id).toBe(r.id);
    expect(lido.audio?.segundos).toBe(7);
    expect(lido.audio?.audio).toBeInstanceOf(BlobNode);
    expect(lido.audio?.audio.size).toBe(3);
  });

  it('o 11º rascunho manda o mais antigo para a Entrada, com aviso, sem perder nada', async () => {
    for (let i = 1; i <= LIMITE_RASCUNHOS; i++) await guardarEmSequencia(texto(`rascunho ${i}`));
    expect(criados).toHaveLength(0);
    await guardarEmSequencia(texto('rascunho 11'));

    expect(criados).toHaveLength(1);
    expect(criados[0]).toMatchObject({ estado: 'entrada', texto: 'rascunho 1' });
    const restantes = await listarRascunhos('u1');
    expect(restantes).toHaveLength(LIMITE_RASCUNHOS);
    expect(restantes.some((r) => r.campos.texto === 'rascunho 1')).toBe(false);
    expect(lerEstadoRascunhos().aviso).toBe(AVISO_RASCUNHO_NA_ENTRADA);
  });

  it('rascunho só com áudio vai para a Entrada com "Texto a caminho" e o áudio na fila', async () => {
    entradaDoAudio = 'entrada-9';
    await guardarEmSequencia({ modo: 'texto', texto: '' }, true);
    for (let i = 2; i <= LIMITE_RASCUNHOS + 1; i++) await guardarEmSequencia(texto(`r${i}`));
    expect(criados[0]).toMatchObject({ estado: 'entrada', texto: TEXTO_PROVISORIO });
    expect(vinculos).toEqual([['entrada-9', 'laco-1']]);
  });

  it('sem conta ou sem cota, o laço da Entrada diz que havia um áudio', async () => {
    await guardarEmSequencia(texto('ligar para o banco'), true);
    for (let i = 2; i <= LIMITE_RASCUNHOS + 1; i++) await guardarEmSequencia(texto(`r${i}`));
    expect(criados[0].texto).toBe(`ligar para o banco\n\n${NOTA_AUDIO_SEM_TRANSCRICAO}`);
    expect(vinculos).toHaveLength(0);
  });

  it('se a Entrada falha, o rascunho mais antigo fica guardado', async () => {
    reiniciarLojaRascunhos({
      ...portasFalsas('u1'),
      criarNaEntrada: async () => {
        throw new Error('sem banco');
      },
    });
    for (let i = 1; i <= LIMITE_RASCUNHOS + 1; i++) await guardarEmSequencia(texto(`r${i}`));
    expect(await listarRascunhos('u1')).toHaveLength(LIMITE_RASCUNHOS + 1);
  });

  it('rascunho oculto (laço saindo pela voz) não aparece nem conta; volta à lista se o envio falhar', async () => {
    const oculto = await guardarRascunho({ campos: texto('saindo'), audio: null, oculto: true });
    expect(lerEstadoRascunhos().lista).toHaveLength(0);
    mostrarRascunho(oculto.id);
    expect(lerEstadoRascunhos().lista.map((r) => r.id)).toEqual([oculto.id]);
  });

  it('guardar de novo um rascunho reaberto atualiza o mesmo', async () => {
    const r = await guardarEmSequencia(texto('antes'));
    relogio += 60_000;
    await guardarRascunho({ id: r.id, campos: texto('depois'), audio: null });
    const lista = await listarRascunhos('u1');
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id: r.id, criadoEm: r.criadoEm, campos: { texto: 'depois' } });
  });
});
