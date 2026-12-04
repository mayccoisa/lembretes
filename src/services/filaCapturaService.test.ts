import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  confirmarCaptura,
  escoarFila,
  gravarCaptura,
  lerCaptura,
  listarConfirmadas,
  removerCaptura,
  type RegistroCaptura,
} from './filaCapturaService';

async function limpar() {
  for (const registro of await listarConfirmadas()) await removerCaptura(registro.id);
}

describe('fila da captura', () => {
  beforeEach(limpar);

  it('grava, confirma com comentário e só lista o que foi confirmado', async () => {
    const registro = await gravarCaptura({ titulo: null, texto: 'leite', url: null, imagens: [] });
    expect(await listarConfirmadas()).toHaveLength(0);
    await confirmarCaptura(registro.id, '#mercado');
    const [confirmado] = await listarConfirmadas();
    expect(confirmado.comentario).toBe('#mercado');
    expect(confirmado.confirmadoEm).not.toBeNull();
    await removerCaptura(registro.id);
  });

  it('guarda as tags escolhidas junto do comentário', async () => {
    const registro = await gravarCaptura({ titulo: null, texto: 'leite', url: null, imagens: [] });
    expect((await lerCaptura(registro.id))?.tags).toEqual([]);
    await confirmarCaptura(registro.id, 'comprar', ['mercado', 'casa']);
    const salvo = await lerCaptura(registro.id);
    expect(salvo?.tags).toEqual(['mercado', 'casa']);
    expect(salvo?.comentario).toBe('comprar');
    await removerCaptura(registro.id);
  });

  it('escoa em ordem e remove só depois de o envio confirmar', async () => {
    const primeiro = await gravarCaptura({ titulo: 'A', texto: null, url: null, imagens: [] });
    const segundo = await gravarCaptura({ titulo: 'B', texto: null, url: null, imagens: [] });
    await confirmarCaptura(segundo.id, '');
    await confirmarCaptura(primeiro.id, '');
    const ordem: string[] = [];
    const aguardar = vi.fn(async (lacoId: string) => {
      // Enquanto o envio não confirma, o registro continua no aparelho.
      expect(await lerCaptura(lacoId)).not.toBeNull();
    });
    const enviados = await escoarFila({
      enviar: async (registro: RegistroCaptura) => {
        ordem.push(registro.titulo ?? '');
        return [registro.id];
      },
      aguardar,
    });
    expect(enviados).toBe(2);
    expect(ordem).toEqual(['A', 'B']);
    expect(aguardar).toHaveBeenCalledTimes(2);
    expect(await listarConfirmadas()).toHaveLength(0);
  });

  it('mantém o registro quando o envio falha', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const registro = await gravarCaptura({ titulo: null, texto: 'pilhas', url: null, imagens: [] });
    await confirmarCaptura(registro.id, '');
    const enviados = await escoarFila({
      enviar: async () => ['laco-1'],
      aguardar: async () => {
        throw new Error('anexo falhou');
      },
    });
    expect(enviados).toBe(0);
    expect(await lerCaptura(registro.id)).not.toBeNull();
  });
});
