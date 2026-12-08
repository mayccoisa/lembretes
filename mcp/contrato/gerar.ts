/**
 * Gera o contrato a partir do servidor Node: mcp/contrato/ferramentas.json (o tools/list publicado)
 * e o "esperado" de cada caso em mcp/contrato/casos/*.json, sobre a semente e o "agora" do arquivo.
 * Rodar da raiz do repositório: npx tsx mcp/contrato/gerar.ts
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import {
  ARQUIVO_FERRAMENTAS,
  chamarCaso,
  conectarEmMemoria,
  fixarAgora,
  lerArquivosCasos,
  prepararBanco,
} from './apoio';

async function principal() {
  const pastaTemp = mkdtempSync(path.join(tmpdir(), 'lembretes-contrato-'));
  try {
    const client = await conectarEmMemoria();
    const { tools } = await client.listTools();
    writeFileSync(ARQUIVO_FERRAMENTAS, JSON.stringify(tools, null, 2) + '\n');
    await client.close();

    for (const { arquivo, conteudo } of lerArquivosCasos()) {
      prepararBanco(path.join(pastaTemp, `${path.basename(arquivo, '.json')}.db`), conteudo.semente);
      const soltar = fixarAgora(conteudo.agora);
      try {
        const cliente = await conectarEmMemoria();
        for (const caso of conteudo.casos) {
          caso.esperado = await chamarCaso(cliente, caso);
        }
        await cliente.close();
      } finally {
        soltar();
      }
      writeFileSync(arquivo, JSON.stringify(conteudo, null, 2) + '\n');
    }
  } finally {
    rmSync(pastaTemp, { recursive: true, force: true });
  }
}

await principal();
