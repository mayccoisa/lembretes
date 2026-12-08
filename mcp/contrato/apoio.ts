/**
 * Apoio do contrato comum aos dois servidores MCP (Node em mcp/servidor.ts e Rust em
 * src-tauri/src/mcp). Usado pelo gerador (mcp/contrato/gerar.ts) e pelo teste (mcp/contrato.test.ts).
 */
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mcpListarTodos } from '../banco';
import { criarServidorMcp } from '../servidor';

// Os casos de contrato gravam hora local sem fuso: gerar.ts e contrato.test.ts rodam sempre em
// America/Sao_Paulo (o Rust fixa o mesmo fuso em lacos::fuso nos testes), qualquer que seja a máquina.
process.env.TZ = 'America/Sao_Paulo';

export const PASTA_CONTRATO = path.resolve(process.cwd(), 'mcp', 'contrato');
export const PASTA_CASOS = path.join(PASTA_CONTRATO, 'casos');
export const ARQUIVO_FERRAMENTAS = path.join(PASTA_CONTRATO, 'ferramentas.json');

export interface Caso {
  nome: string;
  ferramenta: string;
  entrada: Record<string, unknown>;
  /** Chaves cujo valor muda a cada execução (id gerado, createdAt de escrita); o comparador troca por "<volatil>". */
  volateis?: string[];
  /** "texto" compara o texto exato; "isError" compara só se deu erro (validação de entrada do SDK). */
  comparar?: 'texto' | 'isError';
  esperado?: { isError: boolean; texto: string };
}

export interface ArquivoCasos {
  descricao: string;
  /** Hora local sem fuso, como o app grava. */
  agora: string;
  semente: string;
  casos: Caso[];
}

export function lerArquivosCasos(): Array<{ arquivo: string; conteudo: ArquivoCasos }> {
  return readdirSync(PASTA_CASOS)
    .filter((nome) => nome.endsWith('.json'))
    .sort()
    .map((nome) => {
      const arquivo = path.join(PASTA_CASOS, nome);
      return { arquivo, conteudo: JSON.parse(readFileSync(arquivo, 'utf8')) as ArquivoCasos };
    });
}

/** Fixa o relógio do processo (new Date() sem argumento e Date.now()). Devolve a função que solta. */
export function fixarAgora(iso: string): () => void {
  const Original = Date;
  const fixo = new Original(iso).getTime();
  class DataFixa extends Original {
    constructor(...args: unknown[]) {
      if (args.length === 0) {
        super(fixo);
      } else {
        super(...(args as [string]));
      }
    }
    static now() {
      return fixo;
    }
  }
  globalThis.Date = DataFixa as DateConstructor;
  return () => {
    globalThis.Date = Original;
  };
}

/** Cria o esquema pelo próprio banco.ts e aplica a semente do contrato. */
export function prepararBanco(caminho: string, semente: string): void {
  process.env.LEMBRETES_DB_PATH = caminho;
  mcpListarTodos();
  const db = new DatabaseSync(caminho);
  try {
    db.exec(readFileSync(path.join(PASTA_CONTRATO, semente), 'utf8'));
  } finally {
    db.close();
  }
}

export async function conectarEmMemoria(): Promise<Client> {
  const [lado, outro] = InMemoryTransport.createLinkedPair();
  const servidor = criarServidorMcp();
  await servidor.connect(outro);
  const client = new Client({ name: 'lembretes-contrato', version: '1.0.0' });
  await client.connect(lado);
  return client;
}

/** Chama a ferramenta e devolve o par comparável { isError, texto }. */
export async function chamarCaso(client: Client, caso: Caso): Promise<{ isError: boolean; texto: string }> {
  const r = await client.callTool({ name: caso.ferramenta, arguments: caso.entrada });
  const conteudo = (r.content as Array<{ type: string; text?: string }>)[0];
  return { isError: r.isError === true, texto: conteudo?.text ?? '' };
}

/**
 * Troca o valor de cada chave volátil por "<volatil>" direto no texto JSON, sem reordenar as chaves
 * (a ordem faz parte do contrato). Mesmo algoritmo de `normalizar_volateis` no Rust.
 */
export function normalizarVolateis(texto: string, chaves: ReadonlyArray<string> = []): string {
  let saida = texto;
  for (const chave of chaves) {
    const marca = `"${chave}":`;
    let inicio = 0;
    let resultado = '';
    for (;;) {
      const pos = saida.indexOf(marca, inicio);
      if (pos < 0) break;
      const valorInicio = pos + marca.length;
      let fim = valorInicio;
      if (saida[fim] === '"') {
        fim += 1;
        while (fim < saida.length && saida[fim] !== '"') fim += saida[fim] === '\\' ? 2 : 1;
        fim += 1;
      } else {
        while (fim < saida.length && !',}]'.includes(saida[fim])) fim += 1;
      }
      resultado += saida.slice(inicio, valorInicio) + '"<volatil>"';
      inicio = fim;
    }
    saida = resultado + saida.slice(inicio);
  }
  return saida;
}
