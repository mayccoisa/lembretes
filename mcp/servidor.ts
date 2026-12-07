import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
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

const GUIA_AGENTE = `Lembretes e o aplicativo nativo de PC do Maycon inspirado no Google Keep, onde cada lembrete e um laco visual.
Como operar bem como agente de IA:
1. Antes de criar lembretes a partir de analise de canais (Slack, Jira, WhatsApp, e-mail, Product Hub), consulte listar_lacos ou resumo_vencimentos_hoje para entender o que ja esta ativo.
2. Sempre preencha chaveExterna (ex.: "slack:#produto:demanda-login" ou "jira:WAI-402") e canalOrigem (ex.: "Slack · #produto") ao registrar demandas ocultas: assim novas analises atualizam o mesmo laco sem duplicar cards no mural.
3. Semantica recomendada das cores de fita (corFita):
   * carmim: urgente, bloqueio ou prazo critico hoje
   * ambar: demanda oculta detectada em canal que exige acompanhamento
   * ceu: lembrete recorrente de verificacao ou ritual
   * salvia: rotina leve ou pessoal
   * lavanda: ideia, estrategia ou discovery
   * pessego: retorno pendente com pessoa ou stakeholder
4. Para acompanhamentos continuos de demandas ocultas, defina recorrencia ("diaria", "dias-uteis", "semanal", "mensal", "intervalo-horas" ou "intervalo-dias") e lembrarEm em ISO 8601. Quando o usuario desfaz um laco recorrente hoje, o sistema o oculta hoje e reagenda automaticamente para o proximo ciclo.
5. Use tags para agrupar lacos por assunto (ex.: "mercado", "produto", "casa"): ate 5 por laco, minusculas, sem espaco, ate 24 caracteres; acento e caixa nao diferenciam ("Mercado" e "mercado" sao a mesma tag). Antes de criar uma tag nova, veja as que ja existem em listar_tags (inclui as cadastradas sem laco, com icone) e reuse. Para listar so um assunto, passe tag em listar_lacos. Tag e assunto; a cor da fita continua sendo urgencia.
6. Pasta e o LUGAR do laco (tag e assunto): cada laco fica em no maximo uma pasta ou em "Sem pasta". Veja as pastas em listar_pastas antes de criar outra; pasta se informa por nome (caixa e acento nao diferenciam) ou id. Para guardar um laco existente use mover_laco_para_pasta; para criar ja dentro de uma pasta passe pasta em criar_ou_atualizar_laco. Apagar uma pasta nunca apaga laco: os lacos dela voltam para Sem pasta.`;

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
    'Explica como o aplicativo Lembretes funciona, semantica das cores de fita, opcoes de recorrencia e retorna o retrato atual de vencimentos de hoje.',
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
    'Retorna quantos e quais lembretes vencem hoje (incluindo atrasados visiveis), ideal para avisar o usuario das prioridades do dia.',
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
    'Lista os lacos do mural com filtros opcionais por visao (ativos, agendados para proximo ciclo, desfeitos ou todos), busca textual (que tambem encontra por tag), tag exata, pasta (nome ou id) ou somente os Sem pasta, canalOrigem ou somente os que vencem hoje. Cada laco vem com pasta: {id, nome} ou null.',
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
    'Cria um novo laco (simples ou recorrente) no mural do Lembretes, opcionalmente ja dentro de uma pasta. Se chaveExterna for informada e ja existir um laco ativo com ela, atualiza o existente sem duplicar (ideal para varreduras recorrentes de demandas ocultas em canais).',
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
    'Edita campos especificos de um laco existente pelo seu id.',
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
    'Marca um laco como concluido. Se o laco tiver recorrencia, esconde hoje e reagenda automaticamente para o proximo ciclo.',
    z.strictObject({ id: z.string().min(1) }),
    lacoSchema,
    (args) => mcpDesfazerLaco(args.id),
    true
  );

  registrar(
    'reamarrar_laco',
    'Traz um laco desfeito (ou agendado para proximo ciclo) de volta para os ativos visiveis de hoje.',
    z.strictObject({ id: z.string().min(1) }),
    lacoSchema,
    (args) => mcpReamarrarLaco(args.id),
    true
  );

  registrar(
    'excluir_laco',
    'Remove logicamente um laco do mural (mantendo registro na tabela imutavel lacos_historico).',
    z.strictObject({ id: z.string().min(1) }),
    z.object({ excluido: z.boolean() }),
    (args) => mcpExcluirLaco(args.id),
    true
  );

  // Tags (cadastro de tags): bloco proprio, so leitura.
  registrar(
    'listar_tags',
    'Lista as tags que ja existem: as usadas nos lacos e as cadastradas no app sem laco, cada uma com o icone escolhido (id ou null) e quantos lacos ativos a usam. Consulte antes de criar tag nova para reusar a existente.',
    z.strictObject({}),
    z.object({
      total: z.number(),
      tags: z.array(z.object({ nome: z.string(), icone: z.string().nullable(), lacosAtivos: z.number() })),
    }),
    () => mcpListarTags()
  );

  registrar(
    'listar_pastas',
    'Lista as pastas do mural (o lugar de cada laco) na ordem do app, com quantos lacos ativos cada uma tem e quantos estao em Sem pasta. Consulte antes de criar pasta nova ou de mover laco.',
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
    'Cria uma pasta vazia. Nome de 1 a 40 caracteres, sem repetir outra pasta (caixa e acento nao diferenciam: "Casa" e "casa" sao a mesma). Se o nome ja existir, o erro devolve o id da pasta existente para voce usar.',
    z.strictObject({
      nome: z.string().max(200).describe('Nome da pasta, ex.: "Casa", "Trabalho". O servidor tira espacos sobrando.'),
    }),
    pastaSchema,
    (args) => mcpCriarPasta(args.nome),
    true
  );

  registrar(
    'renomear_pasta',
    'Troca o nome de uma pasta existente. Os lacos continuam nela. Mesmas regras de nome de criar_pasta; mudar so a caixa da propria pasta e permitido.',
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
    'Apaga uma pasta. Nunca apaga laco: todos os lacos dela voltam para Sem pasta na mesma operacao, e a resposta diz quantos foram. Confirme com o usuario antes quando a pasta tiver lacos.',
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
    'Coloca um laco existente em uma pasta (por nome ou id) ou, com pasta: null, tira de qualquer pasta (Sem pasta). Um laco fica em no maximo uma pasta: mover troca a pasta anterior. mudou: false quando ele ja estava la.',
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
