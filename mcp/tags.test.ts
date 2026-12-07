// @vitest-environment node
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const raiz = process.cwd();
let pastaTemp: string;

async function conectar(dbPath: string): Promise<Client> {
  const client = new Client({ name: 'lembretes-teste-tags', version: '0.1.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--no-warnings', path.join(raiz, 'mcp', 'iniciar.mjs')],
      env: { ...process.env, LEMBRETES_DB_PATH: dbPath },
    })
  );
  return client;
}

async function chamarDados<T = any>(client: Client, nome: string, args: Record<string, unknown> = {}): Promise<T> {
  const resultado = await client.callTool({ name: nome, arguments: args });
  expect(resultado.isError, JSON.stringify(resultado.content)).not.toBe(true);
  return (resultado.structuredContent as { dados: T }).dados;
}


function executar(dbPath: string, sql: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

beforeAll(() => {
  pastaTemp = mkdtempSync(path.join(tmpdir(), 'lembretes-mcp-tags-'));
});

afterAll(() => {
  if (pastaTemp) rmSync(pastaTemp, { recursive: true, force: true });
});

describe('MCP do Lembretes · listar_tags', () => {
  let client: Client;
  let dbPath: string;

  beforeAll(async () => {
    dbPath = path.join(pastaTemp, 'tags.db');
    client = await conectar(dbPath);
  }, 30_000);

  afterAll(async () => {
    await client?.close();
  });

  it('descobre listar_tags como leitura e cita a ferramenta no guia', async () => {
    const ferramenta = (await client.listTools()).tools.find((t) => t.name === 'listar_tags');
    expect(ferramenta).toBeDefined();
    expect(ferramenta?.annotations?.destructiveHint).not.toBe(true);
    const guia = await chamarDados(client, 'entender_lembretes');
    expect(guia.guia).toContain('listar_tags');
  });

  it('sem a tabela do cadastro devolve só as tags em uso, contando os laços ativos', async () => {
    await chamarDados(client, 'criar_ou_atualizar_laco', { titulo: 'Leite', tags: ['Mercado'] });
    await chamarDados(client, 'criar_ou_atualizar_laco', { titulo: 'Pão', tags: ['mercado', 'casa'] });
    const r = await chamarDados(client, 'listar_tags');
    expect(r.tags).toEqual([
      { nome: 'casa', icone: null, lacosAtivos: 1 },
      { nome: 'mercado', icone: null, lacosAtivos: 2 },
    ]);
  });

  it('une as cadastradas vivas com ícone e ignora as apagadas', async () => {
    executar(
      dbPath,
      `CREATE TABLE IF NOT EXISTS tags_cadastro (
         chave TEXT PRIMARY KEY NOT NULL, nome TEXT NOT NULL, icone TEXT,
         created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
       );
       INSERT INTO tags_cadastro (chave, nome, icone, created_at, updated_at, deleted_at) VALUES
         ('mercado', 'mercado', 'carrinho', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z', NULL),
         ('saude', 'saúde', 'coracao', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z', NULL),
         ('velha', 'velha', NULL, '2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z', '2026-12-02T10:00:00Z');`
    );
    const r = await chamarDados(client, 'listar_tags');
    expect(r.total).toBe(3);
    expect(r.tags).toEqual([
      { nome: 'casa', icone: null, lacosAtivos: 1 },
      { nome: 'mercado', icone: 'carrinho', lacosAtivos: 2 },
      { nome: 'saúde', icone: 'coracao', lacosAtivos: 0 },
    ]);
  });
});
