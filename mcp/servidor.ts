import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { readFileSync } from 'node:fs';
import * as z from 'zod/v4';
import { temTag } from '../src/contracts/tags';
import {
  lacoEstaOcultoAteProximoCiclo,
  lacoVenceHoje,
} from '../src/contracts/laco';
import { mcpListarTags } from './banco';
import {
  mcpApagarPasta,
  mcpAtualizarLaco,
  mcpCriarOuAtualizarLaco,
  mcpCriarPasta,
  mcpDesfazerLaco,
  mcpExcluirLaco,
  mcpListarPastas,
  mcpListarTodos,
  mcpMoverLacoParaPasta,
  mcpReamarrarLaco,
  mcpRenomearPasta,
  mcpResolverPasta,
  mcpResumoHoje,
} from './banco';

const CORES = ['carmim', 'ambar', 'salvia', 'ceu', 'lavanda', 'pessego'] as const;
const MODOS = ['texto', 'checklist'] as const;
const RECORRENCIAS = [
  'diaria',
  'dias-uteis',
  'semanal',
  'mensal',
  'intervalo-horas',
  'intervalo-dias',
] as const;

/** Guia do agente e descrições das ferramentas vêm do contrato comum ao servidor Rust (mcp/contrato). */
const PASTA_CONTRATO = new URL('./contrato/', import.meta.url);
const GUIA_AGENTE = readFileSync(new URL('guia-agente.md', PASTA_CONTRATO), 'utf8').trimEnd();
const FERRAMENTAS_CONTRATO = JSON.parse(
  readFileSync(new URL('ferramentas.json', PASTA_CONTRATO), 'utf8')
) as Array<{ name: string; description: string }>;

function descricaoDe(nome: string): string {
  const ferramenta = FERRAMENTAS_CONTRATO.find((f) => f.name === nome);
  if (!ferramenta) {
    throw new Error(`Ferramenta ${nome} ausente em mcp/contrato/ferramentas.json.`);
  }
  return ferramenta.description;
}

const itemSchema = z.object({
  id: z.string(),
  texto: z.string(),
  concluido: z.boolean(),
});

const lacoSchema = z.object({
  id: z.string(),
  titulo: z.string(),
  modo: z.enum(MODOS),
  texto: z.string(),
  itens: z.array(itemSchema),
  corFita: z.enum(CORES),
  imagemUrl: z.string().nullable(),
  imagemNome: z.string().nullable(),
  fixado: z.boolean(),
  ordem: z
    .string()
    .nullable()
    .describe('Chave da ordem manual do mural (comparacao simples de texto). Laco novo entra no topo do seu grupo.'),
  tags: z.array(z.string()).describe('Tags do laco, normalizadas: minusculas, sem espaco, ate 24 caracteres, no maximo 5.'),
  lembrarEm: z.string().nullable(),
  notificadoEm: z.string().nullable(),
  recorrencia: z.enum(RECORRENCIAS).nullable(),
  intervaloRecorrencia: z.number(),
  ocultoAte: z.string().nullable(),
  chaveExterna: z.string().nullable(),
  canalOrigem: z.string().nullable(),
  estado: z.enum(['ativo', 'desfeito', 'entrada']),
  desfeitoEm: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
  syncVersion: z.number(),
  pastaId: z.string().nullable().optional().describe('Id gravado no laco; use o campo pasta, que ja ignora pasta apagada.'),
  pasta: z
    .object({ id: z.string(), nome: z.string() })
    .nullable()
    .describe('Pasta (lugar) em que o laco esta; null e Sem pasta.'),
});

const pastaSchema = z.object({
  id: z.string(),
  nome: z.string(),
  ordem: z.string().nullable(),
  lacosAtivos: z.number().describe('Lacos ativos nesta pasta (inclui os agendados para o proximo ciclo).'),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const refPasta = z
  .string()
  .min(1)
  .max(200)
  .describe('Nome da pasta (caixa e acento nao diferenciam) ou o id devolvido por listar_pastas.');

export function criarServidorMcp() {
  const server = new McpServer(
    { name: 'lembretes', version: '0.6.0' },
    { instructions: GUIA_AGENTE }
  );

  function registrar<I extends z.ZodRawShape, O extends z.ZodType>(
    nome: string,
    descricao: string,
    entrada: z.ZodObject<I>,
    saida: O,
    executar: (args: z.output<z.ZodObject<I>>) => unknown,
    escrita = false
  ) {
    server.registerTool(
      nome,
      {
        description: descricao,
        inputSchema: entrada,
        outputSchema: z.object({ dados: saida }),
        annotations: {
          readOnlyHint: !escrita,
          destructiveHint: nome === 'excluir_laco' || nome === 'apagar_pasta',
          idempotentHint:
            !escrita ||
            nome === 'criar_ou_atualizar_laco' ||
            nome === 'renomear_pasta' ||
            nome === 'mover_laco_para_pasta',
          openWorldHint: false,
        },
      },
      async (args) => {
        try {
          const dados = saida.parse(executar(args));
          const structuredContent = { dados };
          return {
            structuredContent,
            content: [{ type: 'text' as const, text: JSON.stringify(structuredContent) }],
          };
        } catch (err) {
          const mensagem = err instanceof Error ? err.message : 'Falha ao executar operacao no Lembretes.';
          return {
            isError: true,
            content: [{ type: 'text' as const, text: JSON.stringify({ erro: mensagem }) }],
          };
        }
      }
    );
  }

  registrar(
    'entender_lembretes',
    descricaoDe('entender_lembretes'),
    z.strictObject({}),
    z.object({
      guia: z.string(),
      coresDisponiveis: z.array(z.enum(CORES)),
      recorrenciasDisponiveis: z.array(z.enum(RECORRENCIAS)),
      resumoHoje: z.object({
        totalAtivosVisiveis: z.number(),
        totalAgendadosProximoCiclo: z.number(),
        totalVencendoHoje: z.number(),
        totalJaNoHorarioOuAtrasados: z.number(),
      }),
    }),
    () => {
      const r = mcpResumoHoje();
      return {
        guia: GUIA_AGENTE,
        coresDisponiveis: [...CORES],
        recorrenciasDisponiveis: [...RECORRENCIAS],
        resumoHoje: {
          totalAtivosVisiveis: r.totalAtivosVisiveis,
          totalAgendadosProximoCiclo: r.totalAgendadosProximoCiclo,
          totalVencendoHoje: r.totalVencendoHoje,
          totalJaNoHorarioOuAtrasados: r.totalJaNoHorarioOuAtrasados,
        },
      };
    }
  );

  registrar(
    'resumo_vencimentos_hoje',
    descricaoDe('resumo_vencimentos_hoje'),
    z.strictObject({}),
    z.object({
      totalAtivosVisiveis: z.number(),
      totalAgendadosProximoCiclo: z.number(),
      totalVencendoHoje: z.number(),
      totalJaNoHorarioOuAtrasados: z.number(),
      lembretesDeHoje: z.array(lacoSchema),
    }),
    () => mcpResumoHoje()
  );

  registrar(
    'listar_lacos',
    descricaoDe('listar_lacos'),
    z.strictObject({
      visao: z.enum(['ativos', 'agendados', 'desfeitos', 'todos']).default('ativos'),
      busca: z.string().optional(),
      tag: z
        .string()
        .optional()
        .describe('Devolve so os lacos com esta tag (ignora acento e caixa; o # inicial e opcional).'),
      pasta: refPasta
        .optional()
        .describe('Devolve so os lacos desta pasta, por nome (caixa e acento nao diferenciam) ou id. Nao combine com semPasta.'),
      semPasta: z
        .boolean()
        .default(false)
        .describe('true devolve so os lacos que nao estao em nenhuma pasta.'),
      canalOrigem: z.string().optional(),
      somenteHoje: z.boolean().default(false),
    }),
    z.object({
      total: z.number(),
      lacos: z.array(lacoSchema),
    }),
    (args) => {
      if (args.pasta && args.semPasta) {
        throw new Error('Use pasta ou semPasta, nao os dois: um laco esta em uma pasta ou em Sem pasta.');
      }
      const pastaFiltro = args.pasta ? mcpResolverPasta(args.pasta) : null;
      const agora = new Date();
      const agoraMs = agora.getTime();
      let lista = mcpListarTodos();

      if (pastaFiltro) {
        lista = lista.filter((l) => l.pasta?.id === pastaFiltro.id);
      } else if (args.semPasta) {
        lista = lista.filter((l) => l.pasta === null);
      }

      if (args.visao === 'ativos') {
        lista = lista.filter(
          (l) => l.estado === 'ativo' && !lacoEstaOcultoAteProximoCiclo(l, agoraMs)
        );
      } else if (args.visao === 'agendados') {
        lista = lista.filter((l) => lacoEstaOcultoAteProximoCiclo(l, agoraMs));
      } else if (args.visao === 'desfeitos') {
        lista = lista.filter((l) => l.estado === 'desfeito');
      }

      if (args.somenteHoje) {
        lista = lista.filter((l) => lacoVenceHoje(l, agora));
      }

      if (args.canalOrigem) {
        const alvo = args.canalOrigem.trim().toLowerCase();
        lista = lista.filter((l) => (l.canalOrigem ?? '').toLowerCase().includes(alvo));
      }

      if (args.busca) {
        const termo = args.busca.trim().toLowerCase();
        lista = lista.filter(
          (l) =>
            l.titulo.toLowerCase().includes(termo) ||
            l.texto.toLowerCase().includes(termo) ||
            l.itens.some((i) => i.texto.toLowerCase().includes(termo)) ||
            l.tags.some((t) => termo.replace(/^#/, '') !== '' && t.includes(termo.replace(/^#/, '')))
        );
      }

      if (args.tag) {
        const alvo = args.tag;
        lista = lista.filter((l) => temTag(l.tags, alvo));
      }

      return { total: lista.length, lacos: lista };
    }
  );

  registrar(
    'criar_ou_atualizar_laco',
    descricaoDe('criar_ou_atualizar_laco'),
    z.strictObject({
      titulo: z.string().max(240).optional(),
      modo: z.enum(MODOS).default('texto'),
      texto: z.string().max(10_000).optional(),
      itensChecklist: z.array(z.string().min(1)).max(80).optional(),
      corFita: z.enum(CORES).default('ambar'),
      fixado: z.boolean().default(false),
      tags: z
        .array(z.string().min(1))
        .max(5)
        .optional()
        .describe('Ate 5 tags de assunto, ex.: ["mercado", "casa"]. Reuse as que ja existem; o servidor normaliza.'),
      lembrarEm: z
        .string()
        .nullable()
        .optional()
        .describe('Data e hora ISO 8601 do lembrete, ex.: 2026-11-20T09:00:00-03:00'),
      recorrencia: z.enum(RECORRENCIAS).nullable().optional(),
      intervaloRecorrencia: z.number().int().min(1).max(365).default(1),
      chaveExterna: z
        .string()
        .max(200)
        .optional()
        .describe('Identificador unico da demanda no canal para evitar duplicatas'),
      canalOrigem: z
        .string()
        .max(120)
        .optional()
        .describe('Nome curto da fonte analisada, ex.: Slack · #produto, Jira, Hub'),
      pasta: refPasta
        .nullable()
        .optional()
        .describe(
          'Pasta onde o laco fica, por nome ou id; a pasta precisa existir (crie com criar_pasta). null deixa em Sem pasta. Omitido: laco novo fica em Sem pasta e o atualizado por chaveExterna continua onde esta.'
        ),
    }),
    z.object({
      acao: z.enum(['criado', 'atualizado']),
      laco: lacoSchema,
    }),
    (args) =>
      mcpCriarOuAtualizarLaco(
        {
        titulo: args.titulo,
        modo: args.modo,
        texto: args.texto,
        itens: args.itensChecklist?.map((t, idx) => ({
          id: `chk-${Date.now()}-${idx}`,
          texto: t,
          concluido: false,
        })),
        corFita: args.corFita,
        fixado: args.fixado,
        lembrarEm: args.lembrarEm ?? null,
        recorrencia: args.recorrencia ?? null,
        intervaloRecorrencia: args.intervaloRecorrencia,
        chaveExterna: args.chaveExterna ?? null,
        canalOrigem: args.canalOrigem ?? null,
        tags: args.tags,
        },
        args.pasta
      ),
    true
  );

  registrar(
    'atualizar_laco',
    descricaoDe('atualizar_laco'),
    z.strictObject({
      id: z.string().min(1),
      titulo: z.string().max(240).optional(),
      texto: z.string().max(10_000).optional(),
      corFita: z.enum(CORES).optional(),
      fixado: z.boolean().optional(),
      tags: z
        .array(z.string().min(1))
        .max(5)
        .optional()
        .describe('Substitui a lista inteira de tags do laco; [] tira todas.'),
      lembrarEm: z.string().nullable().optional(),
      recorrencia: z.enum(RECORRENCIAS).nullable().optional(),
      intervaloRecorrencia: z.number().int().min(1).max(365).optional(),
      ocultoAte: z.string().nullable().optional(),
      canalOrigem: z.string().nullable().optional(),
    }),
    lacoSchema,
    (args) => mcpAtualizarLaco(args),
    true
  );

  registrar(
    'desfazer_laco',
    descricaoDe('desfazer_laco'),
    z.strictObject({ id: z.string().min(1) }),
    lacoSchema,
    (args) => mcpDesfazerLaco(args.id),
    true
  );

  registrar(
    'reamarrar_laco',
    descricaoDe('reamarrar_laco'),
    z.strictObject({ id: z.string().min(1) }),
    lacoSchema,
    (args) => mcpReamarrarLaco(args.id),
    true
  );

  registrar(
    'excluir_laco',
    descricaoDe('excluir_laco'),
    z.strictObject({ id: z.string().min(1) }),
    z.object({ excluido: z.boolean() }),
    (args) => mcpExcluirLaco(args.id),
    true
  );

  // Tags (cadastro de tags): bloco proprio, so leitura.
  registrar(
    'listar_tags',
    descricaoDe('listar_tags'),
    z.strictObject({}),
    z.object({
      total: z.number(),
      tags: z.array(z.object({ nome: z.string(), icone: z.string().nullable(), lacosAtivos: z.number() })),
    }),
    () => mcpListarTags()
  );

  registrar(
    'listar_pastas',
    descricaoDe('listar_pastas'),
    z.strictObject({}),
    z.object({
      total: z.number(),
      pastas: z.array(pastaSchema),
      semPasta: z.object({ lacosAtivos: z.number() }),
    }),
    () => mcpListarPastas()
  );

  registrar(
    'criar_pasta',
    descricaoDe('criar_pasta'),
    z.strictObject({
      nome: z.string().max(200).describe('Nome da pasta, ex.: "Casa", "Trabalho". O servidor tira espacos sobrando.'),
    }),
    pastaSchema,
    (args) => mcpCriarPasta(args.nome),
    true
  );

  registrar(
    'renomear_pasta',
    descricaoDe('renomear_pasta'),
    z.strictObject({
      pasta: refPasta.describe('Pasta a renomear, pelo nome atual ou id.'),
      novoNome: z.string().max(200).describe('Novo nome, de 1 a 40 caracteres.'),
    }),
    pastaSchema.extend({ nomeAnterior: z.string() }),
    (args) => mcpRenomearPasta(args.pasta, args.novoNome),
    true
  );

  registrar(
    'apagar_pasta',
    descricaoDe('apagar_pasta'),
    z.strictObject({
      pasta: refPasta.describe('Pasta a apagar, pelo nome ou id.'),
    }),
    z.object({
      pastaApagada: z.object({ id: z.string(), nome: z.string() }),
      lacosDevolvidosParaSemPasta: z.number(),
    }),
    (args) => mcpApagarPasta(args.pasta),
    true
  );

  registrar(
    'mover_laco_para_pasta',
    descricaoDe('mover_laco_para_pasta'),
    z.strictObject({
      id: z.string().min(1).describe('Id do laco, como vem em listar_lacos.'),
      pasta: refPasta.nullable().describe('Pasta de destino por nome ou id; null tira o laco da pasta.'),
    }),
    z.object({ mudou: z.boolean(), laco: lacoSchema }),
    (args) => mcpMoverLacoParaPasta(args.id, args.pasta),
    true
  );

  return server;
}

export function iniciarServidorMcp() {
  const handle = serveStdio(criarServidorMcp);
  for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sinal, () => {
      void handle.close();
    });
  }
}
