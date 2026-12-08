// @vitest-environment node
/**
 * Contrato do MCP (Fatia 3a): o servidor Node publica exatamente mcp/contrato/ferramentas.json e
 * responde cada caso de mcp/contrato/casos/*.json como o esperado gravado. O lado Rust roda os
 * mesmos arquivos em src-tauri/src/mcp/testes_contrato.rs.
 */
import type { Client } from '@modelcontextprotocol/client';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ARQUIVO_FERRAMENTAS,
  chamarCaso,
  conectarEmMemoria,
  fixarAgora,
  lerArquivosCasos,
  normalizarVolateis,
  prepararBanco,
} from './contrato/apoio';

const pastaTemp = mkdtempSync(path.join(tmpdir(), 'lembretes-contrato-'));
const caminhoOriginal = process.env.LEMBRETES_DB_PATH;

afterAll(() => {
  if (caminhoOriginal === undefined) delete process.env.LEMBRETES_DB_PATH;
  else process.env.LEMBRETES_DB_PATH = caminhoOriginal;
  rmSync(pastaTemp, { recursive: true, force: true });
});

describe('contrato MCP · tools/list', () => {
  it('o tools/list ao vivo do Node é idêntico a mcp/contrato/ferramentas.json, na mesma ordem', async () => {
    prepararBanco(path.join(pastaTemp, 'lista.db'), 'semente.sql');
    const client = await conectarEmMemoria();
    const { tools } = await client.listTools();
    await client.close();
    const arquivo = JSON.parse(readFileSync(ARQUIVO_FERRAMENTAS, 'utf8'));
    expect(JSON.stringify(tools)).toBe(JSON.stringify(arquivo));
    expect(arquivo).toHaveLength(14);
  });
});

for (const { arquivo, conteudo } of lerArquivosCasos()) {
  describe(`contrato MCP · ${path.basename(arquivo)}`, () => {
    let client: Client;
    let soltar = () => {};

    it('prepara a semente', async () => {
      prepararBanco(path.join(pastaTemp, path.basename(arquivo, '.json') + '.db'), conteudo.semente);
      soltar = fixarAgora(conteudo.agora);
      client = await conectarEmMemoria();
    });

    for (const caso of conteudo.casos) {
      it(caso.nome, async () => {
        expect(caso.esperado, 'rode npx tsx mcp/contrato/gerar.ts').toBeDefined();
        const obtido = await chamarCaso(client, caso);
        expect(obtido.isError).toBe(caso.esperado!.isError);
        if ((caso.comparar ?? 'texto') === 'texto') {
          expect(normalizarVolateis(obtido.texto, caso.volateis)).toBe(
            normalizarVolateis(caso.esperado!.texto, caso.volateis)
          );
        }
      });
    }

    it('solta o relógio', async () => {
      await client.close();
      soltar();
    });
  });
}

describe('contrato MCP · normalizarVolateis', () => {
  it('troca só o valor das chaves voláteis e mantém a ordem', () => {
    const texto = '{"id":"abc","n":1,"createdAt":"2026-01-01T00:00:00.000Z","syncVersion":7,"x":{"id":"d\\"e"}}';
    expect(normalizarVolateis(texto, ['id', 'createdAt', 'syncVersion'])).toBe(
      '{"id":"<volatil>","n":1,"createdAt":"<volatil>","syncVersion":"<volatil>","x":{"id":"<volatil>"}}'
    );
  });
});
