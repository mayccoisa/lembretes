// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Laco } from '../contracts/laco';
import { criarConta, entrarNaConta, observarConta, sairDaConta } from './contaService';
import { z } from 'zod';
import {
  deRemoto, paraRemoto, planejarPastas, planejarTags, planejarVinculos, remotoSchema, sincronizarLembretes, vinculoDaConta,
} from './sincronizacaoService';

const dispositivos = vi.hoisted(() => ({
  atual: [] as Laco[],
  arquivos: new Map<string, string>(),
}));

// Comandos de tag da sincronia vão direto ao invoke (fora do tauriBridge, que pesa no boot).
vi.mock('@tauri-apps/api/core', () => ({
  // Uma tag local faz o teste com emulador gravar na coleção tags e passar pelas regras.
  invoke: async (comando: string) => (comando === 'listar_tags_para_sincronizar'
    ? [{ chave: 'mercado', nome: 'mercado', icone: 'carrinho', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', deletedAt: null }]
    : true),
}));

vi.mock('./tauriBridge', () => ({
  tauriListarParaSincronizar: async () => structuredClone(dispositivos.atual),
  tauriListarPastasParaSincronizar: async () => ({ pastas: [], vinculos: [] }),
  tauriAplicarPastaRemota: async () => true,
  tauriAplicarVinculoRemoto: async () => true,
  tauriLerImagemSincronizacao: async (nome: string) => dispositivos.arquivos.get(nome),
  tauriSalvarImagem: async (_nome: string, dataUrl: string) => {
    const nome = `${crypto.randomUUID()}.png`;
    dispositivos.arquivos.set(nome, dataUrl.split(',')[1]);
    return `http://asset.localhost/${nome}`;
  },
  tauriAplicarLacoRemoto: async (_uid: string, novo: Laco, anterior?: Laco) => {
    const posicao = dispositivos.atual.findIndex(({ id }) => id === novo.id);
    const atual = dispositivos.atual[posicao];
    if (atual?.syncVersion !== anterior?.syncVersion) return false;
    if (posicao < 0) dispositivos.atual.push(novo);
    else dispositivos.atual[posicao] = novo;
    return true;
  },
}));

describe.skipIf(import.meta.env.VITE_FIREBASE_EMULADOR !== 'true')('sincronização com os emuladores Firebase', () => {
  it('importa os lembretes existentes de dois computadores, com anexo, e propaga a exclusão', async () => {
    const email = `${crypto.randomUUID()}@example.test`;
    const senha = 'senha-do-emulador';
    const id = crypto.randomUUID();
    const nomeArquivo = `${crypto.randomUUID()}.png`;
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kvz0AAAAASUVORK5CYII=';
    dispositivos.arquivos.set(nomeArquivo, png);
    const primeiro: Laco[] = [{
      id, imagemNome: 'print.png', imagemUrl: `http://asset.localhost/${nomeArquivo}`,
      modo: 'checklist', titulo: 'Primeiro PC', texto: '', itens: [{ id: '1', texto: 'Conferir print', concluido: false }],
      corFita: 'ceu', estado: 'ativo', fixado: false, ordem: null, tags: [], lembrarEm: null, notificadoEm: null,
      recorrencia: null, intervaloRecorrencia: 1, ocultoAte: null, chaveExterna: null, canalOrigem: null,
      desfeitoEm: null, createdAt: '2026-11-25T12:00:00Z', updatedAt: '2026-11-25T12:00:00Z',
      deletedAt: null, syncVersion: 1,
    }];
    dispositivos.atual = primeiro;
    await criarConta(email, senha);
    const uid = await new Promise<string>((resolver) => {
      const parar = observarConta((conta) => {
        if (!conta) return;
        parar();
        resolver(conta.uid);
      });
    });
    const { signal } = new AbortController();
    try {
      expect(await sincronizarLembretes(uid, signal)).toEqual({ precisaRepetir: false, falhas: 0 });
      await sairDaConta();
      const idSegundo = crypto.randomUUID();
      dispositivos.atual = [{ ...primeiro[0], id: idSegundo, titulo: 'Segundo PC', imagemNome: null, imagemUrl: null }];
      dispositivos.arquivos.clear();
      await entrarNaConta(email, senha);
      expect(await sincronizarLembretes(uid, signal)).toEqual({ precisaRepetir: false, falhas: 0 });
      expect(dispositivos.atual).toHaveLength(2);
      const baixado = dispositivos.atual.find((laco) => laco.id === id)!;
      expect(baixado).toMatchObject({ id, titulo: 'Primeiro PC', imagemNome: 'print.png', itens: primeiro[0].itens });
      expect(dispositivos.arquivos.get(baixado.imagemUrl?.split('/').at(-1) ?? '')).toBe(png);
      baixado.deletedAt = '2026-11-25T12:01:00Z';
      baixado.updatedAt = baixado.deletedAt;
      baixado.syncVersion++;
      expect(await sincronizarLembretes(uid, signal)).toEqual({ precisaRepetir: false, falhas: 0 });
      dispositivos.atual = primeiro;
      expect(await sincronizarLembretes(uid, signal)).toEqual({ precisaRepetir: false, falhas: 0 });
      expect(dispositivos.atual.find((laco) => laco.id === id)).toMatchObject({ deletedAt: baixado.deletedAt, imagemUrl: null, titulo: '' });
      expect(dispositivos.atual.find((laco) => laco.id === idSegundo)).toMatchObject({ titulo: 'Segundo PC' });
    } finally {
      await sairDaConta();
    }
  }, 25_000);
});

function lacoDaEntrada(): Laco {
  const agora = new Date().toISOString();
  return {
    id: crypto.randomUUID(), titulo: 'Do celular', modo: 'texto', texto: 'leite', itens: [], corFita: 'carmim',
    imagemUrl: null, imagemNome: null, fixado: false, ordem: null, tags: ['mercado'], lembrarEm: null,
    notificadoEm: null, recorrencia: null, intervaloRecorrencia: 1, ocultoAte: null,
    chaveExterna: 'captura:abc:0', canalOrigem: 'android-compartilhar', estado: 'entrada',
    desfeitoEm: null, createdAt: agora, updatedAt: agora, deletedAt: null, syncVersion: 1,
  };
}

describe('Entrada no documento remoto', () => {
  it('grava ativo + entrada e volta como entrada', () => {
    const local = lacoDaEntrada();
    const remoto = paraRemoto(local, null);
    expect(remoto.estado).toBe('ativo');
    expect(remoto.entrada).toBe(true);
    expect(deRemoto(remoto).estado).toBe('entrada');
    const ativo = paraRemoto({ ...local, estado: 'ativo' }, null);
    expect(ativo.entrada).toBeUndefined();
    expect(deRemoto(ativo).estado).toBe('ativo');
  });

  it('o schema da v0.6.0, sem o campo entrada, ainda lê o documento', () => {
    const antigo = remotoSchema.omit({ entrada: true }).extend({ estado: z.enum(['ativo', 'desfeito']) });
    const documento = JSON.parse(JSON.stringify(paraRemoto(lacoDaEntrada(), null)));
    expect(antigo.safeParse(documento).success).toBe(true);
  });
});

describe('pastas e vínculos entre o PC e a conta', () => {
  const pasta = (id: string, updatedAt: string, deletedAt: string | null = null) => ({
    id, nome: id, ordem: null, createdAt: '2026-12-01T10:00:00Z', updatedAt, deletedAt,
  });

  it('sobe a pasta mais nova do PC, desce a mais nova da conta e ignora o empate', () => {
    const locais = [pasta('pc', '2026-12-02T10:00:00+00:00'), pasta('igual', '2026-12-02T10:00:00+00:00'), pasta('velha', '2026-12-01T10:00:00Z')];
    const remotas = new Map([
      ['igual', pasta('igual', '2026-12-02T10:00:00.000Z')],
      ['velha', pasta('velha', '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.000Z')],
      ['conta', pasta('conta', '2026-12-03T10:00:00.000Z')],
    ]);
    const plano = planejarPastas(locais, remotas);
    expect(plano.enviar.map(({ id }) => id)).toEqual(['pc']);
    expect(plano.aplicar.map(({ id }) => id).sort()).toEqual(['conta', 'velha']);
    expect(plano.aplicar.find(({ id }) => id === 'velha')?.deletedAt).toBe('2026-12-03T10:00:00.000Z');
  });

  it('tag: sobe a mais nova do PC, desce a mais nova da conta, inclusive apagada, e ignora o empate', () => {
    const tag = (chave: string, updatedAt: string, deletedAt: string | null = null) => ({
      chave, nome: chave, icone: null, createdAt: '2026-12-01T10:00:00Z', updatedAt, deletedAt,
    });
    const locais = [tag('pc', '2026-12-02T10:00:00+00:00'), tag('igual', '2026-12-02T10:00:00+00:00'), tag('velha', '2026-12-01T10:00:00Z')];
    const remotas = new Map([
      ['igual', tag('igual', '2026-12-02T10:00:00.000Z')],
      ['velha', tag('velha', '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.000Z')],
      ['conta', tag('conta', '2026-12-03T10:00:00.000Z')],
    ]);
    const plano = planejarTags(locais, remotas);
    expect(plano.enviar.map(({ chave }) => chave)).toEqual(['pc']);
    expect(plano.aplicar.map(({ chave }) => chave).sort()).toEqual(['conta', 'velha']);
    expect(plano.aplicar.find(({ chave }) => chave === 'velha')?.deletedAt).toBe('2026-12-03T10:00:00.000Z');
  });

  it('vínculo usa a própria data: o mais novo vence e Sem pasta sem documento não sobe', () => {
    const locais = [
      { lacoId: 'a', pastaId: 'casa', atualizadoEm: '2026-12-02T10:00:00Z' },
      { lacoId: 'b', pastaId: null, atualizadoEm: '2026-12-02T10:00:00Z' },
      { lacoId: 'c', pastaId: 'casa', atualizadoEm: '2026-12-01T10:00:00Z' },
      { lacoId: 'd', pastaId: null, atualizadoEm: '2026-12-05T10:00:00Z' },
    ];
    const remotos = new Map([
      ['c', vinculoDaConta('c', { pastaId: 'mercado', updatedAt: '2026-12-03T10:00:00.000Z', deletedAt: null })],
      ['d', vinculoDaConta('d', { pastaId: 'casa', updatedAt: '2026-12-04T10:00:00.000Z', deletedAt: null })],
      ['e', vinculoDaConta('e', { pastaId: 'casa', updatedAt: '2026-12-04T10:00:00.000Z', deletedAt: '2026-12-04T10:00:00.000Z' })],
    ]);
    const plano = planejarVinculos(locais, remotos);
    expect(plano.enviar.map(({ lacoId }) => lacoId)).toEqual(['a', 'd']);
    expect(plano.aplicar).toEqual([
      { lacoId: 'c', pastaId: 'mercado', atualizadoEm: '2026-12-03T10:00:00.000Z' },
      { lacoId: 'e', pastaId: null, atualizadoEm: '2026-12-04T10:00:00.000Z' },
    ]);
  });
});
