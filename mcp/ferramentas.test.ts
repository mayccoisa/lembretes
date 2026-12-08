// @vitest-environment node
/**
 * registrarFerramentas com um repositório assíncrono (como o Firestore da nuvem) e sem
 * excluirLaco (decisão P5): 13 ferramentas, sem excluir_laco, e as respostas saem das Promises.
 */
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { describe, expect, it } from 'vitest';
import { GUIA_AGENTE, registrarFerramentas } from './ferramentas';
import type { RepositorioLembretes } from './repositorio';

const naoUsado = () => Promise.reject(new Error('nao usado neste teste'));

function repositorioAssincrono(): RepositorioLembretes {
  return {
    resumoHoje: naoUsado,
    listarTodos: () => Promise.resolve([]),
    criarOuAtualizarLaco: naoUsado,
    atualizarLaco: () => Promise.reject(new Error('Laco nao encontrado: x')),
    desfazerLaco: naoUsado,
    reamarrarLaco: naoUsado,
    listarTags: naoUsado,
    listarPastas: () => new Promise((resolve) => setTimeout(() => resolve({ total: 0, pastas: [], semPasta: { lacosAtivos: 2 } }), 5)),
    resolverPasta: naoUsado,
    criarPasta: naoUsado,
    renomearPasta: naoUsado,
    apagarPasta: naoUsado,
    moverLacoParaPasta: naoUsado,
  };
}

async function conectar(): Promise<Client> {
  const server = new McpServer({ name: 'lembretes-teste', version: '0.0.0' }, { instructions: GUIA_AGENTE });
  registrarFerramentas(server, repositorioAssincrono());
  const [lado, outro] = InMemoryTransport.createLinkedPair();
  await server.connect(outro);
  const client = new Client({ name: 'teste', version: '0.0.0' });
  await client.connect(lado);
  return client;
}

describe('registrarFerramentas com repositório assíncrono e sem excluirLaco', () => {
  it('publica 13 ferramentas e nenhuma delas é excluir_laco', async () => {
    const client = await conectar();
    const { tools } = await client.listTools();
    await client.close();
    expect(tools).toHaveLength(13);
    expect(tools.map((t) => t.name)).not.toContain('excluir_laco');
  });

  it('espera a Promise do repositório e devolve o resultado, ou o erro como isError', async () => {
    const client = await conectar();
    const pastas = await client.callTool({ name: 'listar_pastas', arguments: {} });
    const erro = await client.callTool({ name: 'atualizar_laco', arguments: { id: 'x', titulo: 'y' } });
    await client.close();
    expect(pastas.isError).not.toBe(true);
    expect((pastas.content as Array<{ text: string }>)[0].text).toContain('"semPasta":{"lacosAtivos":2}');
    expect(erro.isError).toBe(true);
    expect((erro.content as Array<{ text: string }>)[0].text).toContain('Laco nao encontrado: x');
  });
});
