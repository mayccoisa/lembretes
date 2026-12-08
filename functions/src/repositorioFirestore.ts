/**
 * Repositório das ferramentas MCP sobre a conta (Firestore), fatias 3 e 4 do docs/plano-mcp-nuvem.md.
 *
 * O `uid` chega sempre de fora (do token, na fatia 6) e todo caminho começa em `usuarios/{uid}`:
 * laço ou pasta de outra conta é inalcançável por construção. Mesmo comportamento do SQLite local
 * (mcp/banco.ts), com três diferenças decididas pelo dono em 08/12/2026:
 *   P4 · "vence hoje" no fuso America/Sao_Paulo, qualquer que seja o fuso da máquina da função;
 *   P5 · não existe `excluirLaco`, então a ferramenta `excluir_laco` não é registrada;
 *   pasta do laço só em `lembretes_pasta/{lacoId}`, nunca dentro do documento do laço.
 * Toda escrita é uma transação: lê, aplica a regra de contrato, grava o laço inteiro no formato
 * `paraRemoto` (preservando a `imagem`) com `updatedAt` agora e `syncVersion` + 1, para o app web
 * e o PC adotarem a mudança pela regra de última escrita que já existe.
 */
import { randomUUID } from 'node:crypto';
import type { DocumentReference, DocumentSnapshot, Firestore, Transaction } from 'firebase-admin/firestore';
import type { LacoMcp, PastaDoLaco, PastaMcp, ResumoHojeMcp, TagMcp } from '../../mcp/banco';
import type { RepositorioLembretes } from '../../mcp/repositorio';
import { chaveTag } from '../../src/contracts/cadastroTags';
import {
  calcularProximoCicloRecorrente,
  lacoEstaOcultoAteProximoCiclo,
  lacoTemConteudoValido,
  lacoVenceHoje,
  type AtualizarLacoInput,
  type Laco,
  type NovoLacoInput,
} from '../../src/contracts/laco';
import { gerarChaveEntre } from '../../src/contracts/ordem';
import {
  MENSAGEM_ERRO_NOME_PASTA,
  chaveNomePasta,
  ordenarPastas,
  validarNomePasta,
  type Pasta,
} from '../../src/contracts/pastas';
import { deRemoto, paraRemoto, remotoSchema, type ImagemRemota, type Remoto } from '../../src/contracts/remoto';
import { normalizarListaTags } from '../../src/contracts/tags';

/** P4: as regras de "hoje" usam a hora local do processo; a função roda em UTC. */
export const FUSO_DA_CONTA = 'America/Sao_Paulo';
process.env.TZ = FUSO_DA_CONTA;

export const LIMITE_ESCRITAS_POR_MINUTO = 60;
export const LIMITE_ESCRITAS_POR_DIA = 1000;

interface Vinculo { pastaId: string | null; updatedAt: string; deletedAt: string | null }
interface LacoLido { laco: Laco; imagem: ImagemRemota | null; ref: DocumentReference }
type Gravacao = { ref: DocumentReference; dados: Record<string, unknown> };
type Leitor = Pick<Transaction, 'get'>;

function descreverPastas(pastas: Pasta[]): string {
  return pastas.length ? pastas.map((p) => `"${p.nome}" (id ${p.id})`).join(', ') : 'nenhuma';
}

/** Mesma ordem de campos do mapearLinha do SQLite: a ordem faz parte do contrato. */
function lacoDeRemoto(remoto: Remoto, pastaId: string | null): Laco {
  const d = deRemoto(remoto);
  return {
    id: d.id, titulo: d.titulo, modo: d.modo, texto: d.texto, itens: d.itens, corFita: d.corFita,
    imagemUrl: null, imagemNome: d.imagemNome, fixado: d.fixado, lembrarEm: d.lembrarEm, notificadoEm: null,
    recorrencia: d.recorrencia ?? null, intervaloRecorrencia: d.intervaloRecorrencia ?? 1, ocultoAte: d.ocultoAte,
    chaveExterna: d.chaveExterna, canalOrigem: d.canalOrigem, estado: d.estado, desfeitoEm: d.desfeitoEm,
    createdAt: d.createdAt, updatedAt: d.updatedAt, deletedAt: d.deletedAt, syncVersion: d.syncVersion,
    ordem: d.ordem ?? null, tags: d.tags ?? [], pastaId,
  };
}

function anexarPasta(laco: Laco, vivas: ReadonlyMap<string, Pasta>): LacoMcp {
  const pasta = laco.pastaId ? vivas.get(laco.pastaId) : undefined;
  return { ...laco, pasta: pasta ? { id: pasta.id, nome: pasta.nome } : null };
}

/** ORDER BY fixado DESC, ordem IS NOT NULL, ordem ASC, updated_at DESC do SQLite. */
function compararLacos(a: Laco, b: Laco): number {
  if (a.fixado !== b.fixado) return a.fixado ? -1 : 1;
  const semA = a.ordem === null, semB = b.ordem === null;
  if (semA !== semB) return semA ? -1 : 1;
  if (a.ordem !== b.ordem && a.ordem !== null && b.ordem !== null) return a.ordem < b.ordem ? -1 : 1;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? -1 : 1;
  // Empate de updatedAt: o SQLite cai no rowid, que é a ordem de criação.
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function horaDeSaoPaulo(data: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_DA_CONTA, hour: '2-digit', minute: '2-digit' }).format(data);
}

export function criarRepositorioFirestore(db: Firestore, uid: string): RepositorioLembretes {
  if (!uid || uid.includes('/')) throw new Error('uid da conta inválido.');
  const conta = db.collection('usuarios').doc(uid);
  const lacos = conta.collection('lembretes');
  const pastasCol = conta.collection('pastas');
  const vinculosCol = conta.collection('lembretes_pasta');
  const tagsCol = conta.collection('tags');
  const limiteRef = db.collection('mcp_limites').doc(uid);

  // ---------- leitura (fatia 3) ----------

  async function lerPastas(leitor?: Leitor): Promise<{ vivas: Pasta[]; apagadas: Map<string, string> }> {
    const snap = leitor ? await leitor.get(pastasCol) : await pastasCol.get();
    const vivas: Pasta[] = [];
    const apagadas = new Map<string, string>();
    for (const doc of snap.docs) {
      const d = doc.data();
      if (d.deletedAt) apagadas.set(doc.id, String(d.nome));
      else vivas.push({ id: doc.id, nome: d.nome, ordem: d.ordem ?? null, createdAt: d.createdAt, updatedAt: d.updatedAt, deletedAt: null });
    }
    return { vivas: ordenarPastas(vivas), apagadas };
  }

  async function lerVinculos(leitor?: Leitor): Promise<Map<string, Vinculo>> {
    const snap = leitor ? await leitor.get(vinculosCol) : await vinculosCol.get();
    return new Map(snap.docs.map((doc) => [doc.id, doc.data() as Vinculo]));
  }

  async function lerLacosVivos(leitor?: Leitor): Promise<Array<{ remoto: Remoto; ref: DocumentReference }>> {
    const consulta = lacos.where('deletedAt', '==', null);
    const snap = leitor ? await leitor.get(consulta) : await consulta.get();
    return snap.docs.flatMap((doc) => {
      const lido = lerDocLaco(doc.id, doc.data());
      return lido ? [{ remoto: lido, ref: doc.ref }] : [];
    });
  }

/**
   * Documento fora do contrato (cliente antigo, edição manual) não derruba a listagem: fica de fora
   * e vai para o log só com o id, sem conteúdo. Na leitura por id vira erro que diz o que fazer.
   */
  function lerDocLaco(id: string, dados: unknown): Remoto | null {
    const lido = remotoSchema.safeParse(dados);
    if (lido.success && lido.data.id === id) return lido.data;
    console.warn(`Laco ${id} fora do formato da conta; ignorado pelo MCP.`);
    return null;
  }

  /** Laço ativo (fora da Entrada) com a chaveExterna, pela consulta de igualdade: não lê a conta inteira. */
  async function buscarPorChave(tx: Transaction, chave: string): Promise<{ remoto: Remoto; ref: DocumentReference } | undefined> {
    const snap = await tx.get(lacos.where('chaveExterna', '==', chave));
    for (const doc of snap.docs) {
      const remoto = lerDocLaco(doc.id, doc.data());
      if (remoto && !remoto.deletedAt && deRemoto(remoto).estado === 'ativo') return { remoto, ref: doc.ref };
    }
    return undefined;
  }

  /**
   * Menor ordem entre os ativos do grupo (fixado ou não), como chaveTopoDoGrupoMcp do SQLite.
   * orderBy('ordem') com índice composto (firestore.indexes.json); a Entrada fica de fora em memória.
   */
  async function topoDoGrupo(tx: Transaction, fixado: boolean): Promise<string | null> {
    const PAGINA = 10;
    let consulta = lacos.where('deletedAt', '==', null).where('estado', '==', 'ativo').where('fixado', '==', fixado)
      .where('ordem', '>=', '').orderBy('ordem').limit(PAGINA);
    for (;;) {
      const snap = await tx.get(consulta);
      for (const doc of snap.docs) {
        const remoto = lerDocLaco(doc.id, doc.data());
        if (remoto && !remoto.entrada && remoto.ordem) return remoto.ordem;
      }
      if (snap.size < PAGINA) return null;
      consulta = consulta.startAfter(snap.docs[snap.size - 1]);
    }
  }

  /** Laços vivos que estão na pasta, pelos vínculos não apagados dela. */
  async function lacosDaPasta(tx: Transaction, pastaId: string): Promise<{ vinculoIds: string[]; vivos: Array<{ remoto: Remoto; ref: DocumentReference }> }> {
    const vinculos = await tx.get(vinculosCol.where('pastaId', '==', pastaId).where('deletedAt', '==', null));
    const vinculoIds = vinculos.docs.map((v) => v.id);
    if (vinculoIds.length === 0) return { vinculoIds, vivos: [] };
    const docs = await tx.getAll(...vinculoIds.map((id) => lacos.doc(id)));
    const vivos = docs.flatMap((doc) => {
      const remoto = doc.exists ? lerDocLaco(doc.id, doc.data()) : null;
      return remoto && !remoto.deletedAt ? [{ remoto, ref: doc.ref }] : [];
    });
    return { vinculoIds, vivos };
  }

  function pastaIdDe(vinculos: ReadonlyMap<string, Vinculo>, lacoId: string): string | null {
    const v = vinculos.get(lacoId);
    return v && !v.deletedAt ? v.pastaId ?? null : null;
  }

  function resolverEm(vivas: Pasta[], apagadas: ReadonlyMap<string, string>, bruto: string): Pasta {
    const ref = bruto.trim();
    if (!ref) throw new Error('Informe o nome ou o id da pasta. Para deixar o laco em Sem pasta, mande pasta: null.');
    const porId = vivas.find((p) => p.id === ref);
    if (porId) return porId;
    const chave = chaveNomePasta(ref);
    const porNome = vivas.filter((p) => chaveNomePasta(p.nome) === chave);
    if (porNome.length === 1) return porNome[0];
    if (porNome.length > 1) {
      throw new Error(`O nome "${ref}" corresponde a ${porNome.length} pastas: ${descreverPastas(porNome)}. Repita passando o id da pasta.`);
    }
    const apagada = apagadas.get(ref);
    if (apagada !== undefined) {
      throw new Error(`A pasta "${apagada}" (id ${ref}) foi apagada. Pastas existentes: ${descreverPastas(vivas)}. Use criar_pasta para criar outra.`);
    }
    const parecidas = chave
      ? vivas.filter((p) => { const outra = chaveNomePasta(p.nome); return outra.includes(chave) || chave.includes(outra); })
      : [];
    const sugestao = parecidas.length ? ` Talvez voce quis dizer: ${descreverPastas(parecidas)}.` : '';
    throw new Error(`A pasta "${ref}" nao existe.${sugestao} Pastas existentes: ${descreverPastas(vivas)}. Use listar_pastas para ver os ids ou criar_pasta para criar a pasta antes.`);
  }

  async function listarTodos(): Promise<LacoMcp[]> {
    const [vivos, { vivas }, vinculos] = await Promise.all([lerLacosVivos(), lerPastas(), lerVinculos()]);
    const mapa = new Map(vivas.map((p) => [p.id, p]));
    return vivos
      .map(({ remoto }) => lacoDeRemoto(remoto, pastaIdDe(vinculos, remoto.id)))
      .sort(compararLacos)
      .map((laco) => anexarPasta(laco, mapa));
  }

  function contarAtivosPorPasta(todos: Laco[], vivas: ReadonlyMap<string, Pasta>): Map<string | null, number> {
    const contagem = new Map<string | null, number>();
    for (const laco of todos) {
      if (laco.estado !== 'ativo') continue;
      const chave = laco.pastaId && vivas.has(laco.pastaId) ? laco.pastaId : null;
      contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
    }
    return contagem;
  }

  async function contagemAtual(leitor?: Leitor): Promise<{ vivas: Pasta[]; apagadas: Map<string, string>; contagem: Map<string | null, number> }> {
    const [vivos, pastas, vinculos] = await Promise.all([lerLacosVivos(leitor), lerPastas(leitor), lerVinculos(leitor)]);
    const todos = vivos.map(({ remoto }) => lacoDeRemoto(remoto, pastaIdDe(vinculos, remoto.id)));
    return { ...pastas, contagem: contarAtivosPorPasta(todos, new Map(pastas.vivas.map((p) => [p.id, p]))) };
  }

  // ---------- escrita (fatia 4) ----------

  /** Contador de uso em mcp_limites/{uid}, lido e gravado na mesma transação da escrita. */
  async function consumirLimite(tx: Transaction, agora: Date): Promise<Gravacao> {
    const snap = await tx.get(limiteRef);
    const atual = snap.exists ? snap.data()! : {};
    const iso = agora.toISOString();
    const minuto = iso.slice(0, 16), dia = iso.slice(0, 10);
    const noMinuto = atual.minuto === minuto ? Number(atual.escritasMinuto ?? 0) : 0;
    const noDia = atual.dia === dia ? Number(atual.escritasDia ?? 0) : 0;
    if (noMinuto >= LIMITE_ESCRITAS_POR_MINUTO) {
      const libera = new Date(Date.parse(`${minuto}:00.000Z`) + 60_000);
      throw new Error(`Limite de ${LIMITE_ESCRITAS_POR_MINUTO} alteracoes por minuto atingido. Tente de novo a partir das ${horaDeSaoPaulo(libera)} (horario de Brasilia).`);
    }
    if (noDia >= LIMITE_ESCRITAS_POR_DIA) {
      const libera = new Date(Date.parse(`${dia}T00:00:00.000Z`) + 86_400_000);
      throw new Error(`Limite de ${LIMITE_ESCRITAS_POR_DIA} alteracoes por dia atingido. Tente de novo a partir das ${horaDeSaoPaulo(libera)} (horario de Brasilia).`);
    }
    return {
      ref: limiteRef,
      dados: { minuto, escritasMinuto: noMinuto + 1, dia, escritasDia: noDia + 1, expiraEm: new Date(agora.getTime() + 2 * 86_400_000) },
    };
  }

  /** Lê o limite, roda as leituras de `passo` e só então grava: o Firestore exige leituras antes das escritas. */
  async function escrever<T>(passo: (tx: Transaction, agora: Date) => Promise<{ resultado: T; gravacoes: Gravacao[] }>): Promise<T> {
    return db.runTransaction(async (tx) => {
      const agora = new Date();
      const limite = await consumirLimite(tx, agora);
      const { resultado, gravacoes } = await passo(tx, agora);
      if (gravacoes.length === 0) return resultado; // nada mudou: não gasta cota
      for (const g of gravacoes) tx.set(g.ref, g.dados);
      tx.set(limite.ref, limite.dados);
      return resultado;
    });
  }

  async function lerLacoTx(tx: Transaction, id: string, vinculos?: ReadonlyMap<string, Vinculo>, mensagem?: string): Promise<LacoLido> {
    const ref = lacos.doc(id);
    const snap: DocumentSnapshot = await tx.get(ref);
    const dados = snap.exists ? snap.data() : undefined;
    if (!dados || dados.deletedAt) throw new Error(mensagem ?? `Laco nao encontrado: ${id}`);
    const remoto = lerDocLaco(id, dados);
    if (!remoto) throw new Error(`O laco ${id} esta num formato que o MCP nao reconhece. Abra o Lembretes no app para ele ser regravado e tente de novo.`);
    let pastaId: string | null;
    if (vinculos) pastaId = pastaIdDe(vinculos, id);
    else {
      const v = await tx.get(vinculosCol.doc(id));
      pastaId = v.exists ? pastaIdDe(new Map([[id, v.data() as Vinculo]]), id) : null;
    }
    return { laco: lacoDeRemoto(remoto, pastaId), imagem: remoto.imagem, ref };
  }

  /** O laço inteiro, sem merge, como os clientes gravam; `pastaId` fica de fora (remotoSchema descarta). */
  function gravarLaco(lido: LacoLido, laco: Laco): Gravacao {
    return { ref: lido.ref, dados: paraRemoto(laco, lido.imagem) as unknown as Record<string, unknown> };
  }

  function subir(laco: Laco, agoraIso: string, mudancas: Partial<Laco>): Laco {
    return { ...laco, ...mudancas, updatedAt: agoraIso, syncVersion: laco.syncVersion + 1 };
  }

  function editar(atual: Laco, input: AtualizarLacoInput, agoraIso: string): Laco {
    const mudouLembrar = input.lembrarEm !== undefined && input.lembrarEm !== atual.lembrarEm;
    return subir(atual, agoraIso, {
      titulo: input.titulo !== undefined ? input.titulo.trim() : atual.titulo,
      modo: input.modo ?? atual.modo,
      texto: input.texto !== undefined ? input.texto : atual.texto,
      itens: input.itens !== undefined ? input.itens : atual.itens,
      corFita: input.corFita ?? atual.corFita,
      fixado: input.fixado !== undefined ? input.fixado : atual.fixado,
      lembrarEm: input.lembrarEm !== undefined ? input.lembrarEm : atual.lembrarEm,
      notificadoEm: mudouLembrar ? null : input.notificadoEm !== undefined ? input.notificadoEm : atual.notificadoEm,
      recorrencia: input.recorrencia !== undefined ? input.recorrencia : atual.recorrencia,
      intervaloRecorrencia: input.intervaloRecorrencia !== undefined ? Math.max(1, Math.floor(input.intervaloRecorrencia)) : atual.intervaloRecorrencia,
      ocultoAte: input.ocultoAte !== undefined ? input.ocultoAte : atual.ocultoAte,
      chaveExterna: input.chaveExterna !== undefined ? input.chaveExterna : atual.chaveExterna,
      canalOrigem: input.canalOrigem !== undefined ? input.canalOrigem : atual.canalOrigem,
      ordem: input.ordem !== undefined ? input.ordem : atual.ordem,
      tags: input.tags !== undefined ? normalizarListaTags(input.tags) : atual.tags,
    });
  }

  /**
   * Troca a pasta do laço: vínculo em lembretes_pasta e o laço com updatedAt e syncVersion novos,
   * como o SQLite faz. Devolve null quando o laço já estava nessa pasta.
   */
  function trocarPasta(lido: LacoLido, vivas: ReadonlyMap<string, Pasta>, pastaId: string | null, agoraIso: string): { laco: Laco; gravacoes: Gravacao[] } | null {
    const efetiva = lido.laco.pastaId && vivas.has(lido.laco.pastaId) ? lido.laco.pastaId : null;
    if (efetiva === pastaId) return null;
    const laco = subir(lido.laco, agoraIso, { pastaId });
    const vinculo: Vinculo = { pastaId, updatedAt: agoraIso, deletedAt: null };
    return { laco, gravacoes: [gravarLaco(lido, laco), { ref: vinculosCol.doc(lido.laco.id), dados: { ...vinculo } }] };
  }

  function erroNomePasta(vivas: Pasta[], bruto: string, ignorarId?: string): string | null {
    const validacao = validarNomePasta(bruto, vivas, ignorarId);
    if (validacao.ok) return null;
    if (validacao.erro === 'repetido') {
      const chave = chaveNomePasta(bruto);
      const dona = vivas.find((p) => p.id !== ignorarId && chaveNomePasta(p.nome) === chave);
      return `${MENSAGEM_ERRO_NOME_PASTA.repetido} A pasta "${dona?.nome}" (id ${dona?.id}) ja usa esse nome (caixa e acento nao diferenciam). Use essa pasta ou escolha outro nome.`;
    }
    return MENSAGEM_ERRO_NOME_PASTA[validacao.erro];
  }

  function pastaParaGravar(p: Pasta): Record<string, unknown> {
    return { nome: p.nome, ordem: p.ordem ?? null, createdAt: p.createdAt, updatedAt: p.updatedAt, deletedAt: p.deletedAt ?? null };
  }

  return {
    listarTodos,

    async resumoHoje(): Promise<ResumoHojeMcp> {
      const todos = await listarTodos();
      const agora = new Date();
      const agoraMs = agora.getTime();
      const vencendoHoje = todos.filter((l) => lacoVenceHoje(l, agora));
      return {
        totalAtivosVisiveis: todos.filter((l) => l.estado === 'ativo' && !lacoEstaOcultoAteProximoCiclo(l, agoraMs)).length,
        totalAgendadosProximoCiclo: todos.filter((l) => lacoEstaOcultoAteProximoCiclo(l, agoraMs)).length,
        totalVencendoHoje: vencendoHoje.length,
        totalJaNoHorarioOuAtrasados: vencendoHoje.filter((l) => l.lembrarEm && new Date(l.lembrarEm).getTime() <= agoraMs).length,
        lembretesDeHoje: vencendoHoje,
      };
    },

    async listarTags(): Promise<{ total: number; tags: TagMcp[] }> {
      const [vivos, cadastro] = await Promise.all([lerLacosVivos(), tagsCol.get()]);
      const porChave = new Map<string, TagMcp>();
      for (const { remoto } of vivos) {
        const estado = deRemoto(remoto).estado;
        for (const nome of remoto.tags ?? []) {
          const chave = chaveTag(nome);
          if (!chave) continue;
          const atual = porChave.get(chave) ?? { nome, icone: null, lacosAtivos: 0 };
          if (estado === 'ativo') atual.lacosAtivos += 1;
          porChave.set(chave, atual);
        }
      }
      for (const doc of cadastro.docs) {
        const tag = doc.data();
        if (tag.deletedAt) continue;
        const atual = porChave.get(doc.id);
        porChave.set(doc.id, { nome: tag.nome, icone: tag.icone ?? null, lacosAtivos: atual?.lacosAtivos ?? 0 });
      }
      const tags = [...porChave.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      return { total: tags.length, tags };
    },

    async listarPastas() {
      const { vivas, contagem } = await contagemAtual();
      const pastas: PastaMcp[] = vivas.map((p) => ({
        id: p.id, nome: p.nome, ordem: p.ordem ?? null, lacosAtivos: contagem.get(p.id) ?? 0, createdAt: p.createdAt, updatedAt: p.updatedAt,
      }));
      return { total: pastas.length, pastas, semPasta: { lacosAtivos: contagem.get(null) ?? 0 } };
    },

    async resolverPasta(ref: string): Promise<PastaDoLaco> {
      const { vivas, apagadas } = await lerPastas();
      const pasta = resolverEm(vivas, apagadas, ref);
      return { id: pasta.id, nome: pasta.nome };
    },

    async criarOuAtualizarLaco(input: NovoLacoInput, pastaRef?: string | null) {
      if (!lacoTemConteudoValido(input)) throw new Error('Informe ao menos titulo, texto ou itens para criar o laco.');
      return escrever<{ acao: 'criado' | 'atualizado'; laco: LacoMcp }>(async (tx, agora) => {
        const agoraIso = agora.toISOString();
        const { vivas, apagadas } = await lerPastas(tx);
        const mapa = new Map(vivas.map((p) => [p.id, p]));
        const pastaId = pastaRef === undefined || pastaRef === null ? null : resolverEm(vivas, apagadas, pastaRef).id;
        const chaveLimpa = input.chaveExterna?.trim() || null;
        const existente = chaveLimpa ? await buscarPorChave(tx, chaveLimpa) : undefined;

        if (existente) {
          const lido = await lerLacoTx(tx, existente.remoto.id);
          const gravacoes: Gravacao[] = [];
          if (pastaRef !== undefined) {
            const troca = trocarPasta(lido, mapa, pastaId, agoraIso);
            if (troca) { lido.laco = troca.laco; gravacoes.push(troca.gravacoes[1]); }
          }
          const editado = editar(lido.laco, {
            id: lido.laco.id, titulo: input.titulo, modo: input.modo, texto: input.texto, itens: input.itens,
            corFita: input.corFita, fixado: input.fixado, lembrarEm: input.lembrarEm, recorrencia: input.recorrencia,
            intervaloRecorrencia: input.intervaloRecorrencia, chaveExterna: chaveLimpa, canalOrigem: input.canalOrigem, tags: input.tags,
          }, agoraIso);
          gravacoes.push(gravarLaco(lido, editado));
          return { resultado: { acao: 'atualizado' as const, laco: anexarPasta(editado, mapa) }, gravacoes };
        }

        const fixado = Boolean(input.fixado);
        const topo = await topoDoGrupo(tx, fixado);
        const laco: Laco = {
          id: randomUUID(), titulo: (input.titulo ?? '').trim(), modo: input.modo ?? 'texto', texto: input.texto ?? '',
          itens: (input.itens ?? []).filter((i) => i.texto.trim().length > 0), corFita: input.corFita ?? 'ambar',
          imagemUrl: null, imagemNome: input.imagemNome ?? null, fixado, lembrarEm: input.lembrarEm ?? null, notificadoEm: null,
          recorrencia: input.recorrencia ?? null, intervaloRecorrencia: Math.max(1, Math.floor(input.intervaloRecorrencia ?? 1)),
          ocultoAte: null, chaveExterna: chaveLimpa, canalOrigem: input.canalOrigem?.trim() || null, estado: 'ativo', desfeitoEm: null,
          createdAt: agoraIso, updatedAt: agoraIso, deletedAt: null, syncVersion: 1, ordem: gerarChaveEntre(null, topo),
          tags: normalizarListaTags(input.tags), pastaId,
        };
        const ref = lacos.doc(laco.id);
        const gravacoes: Gravacao[] = [gravarLaco({ laco, imagem: null, ref }, laco)];
        if (pastaId) gravacoes.push({ ref: vinculosCol.doc(laco.id), dados: { pastaId, updatedAt: agoraIso, deletedAt: null } });
        return { resultado: { acao: 'criado' as const, laco: anexarPasta(laco, mapa) }, gravacoes };
      });
    },

    async atualizarLaco(input: AtualizarLacoInput) {
      return escrever(async (tx, agora) => {
        const { vivas } = await lerPastas(tx);
        const lido = await lerLacoTx(tx, input.id);
        const editado = editar(lido.laco, input, agora.toISOString());
        return { resultado: anexarPasta(editado, new Map(vivas.map((p) => [p.id, p]))), gravacoes: [gravarLaco(lido, editado)] };
      });
    },

    async desfazerLaco(id: string) {
      return escrever(async (tx, agora) => {
        const { vivas } = await lerPastas(tx);
        const lido = await lerLacoTx(tx, id);
        const agoraIso = agora.toISOString();
        const atual = lido.laco;
        let novo: Laco;
        if (atual.recorrencia) {
          const ciclo = calcularProximoCicloRecorrente(atual.recorrencia, atual.intervaloRecorrencia, atual.lembrarEm, agora);
          novo = subir(atual, agoraIso, {
            itens: atual.itens.map((i) => ({ ...i, concluido: false })), lembrarEm: ciclo.proximoLembrarEm,
            ocultoAte: ciclo.ocultoAte, notificadoEm: null, estado: 'ativo', desfeitoEm: agoraIso,
          });
        } else {
          novo = subir(atual, agoraIso, { estado: 'desfeito', desfeitoEm: agoraIso });
        }
        return { resultado: anexarPasta(novo, new Map(vivas.map((p) => [p.id, p]))), gravacoes: [gravarLaco(lido, novo)] };
      });
    },

    async reamarrarLaco(id: string) {
      return escrever(async (tx, agora) => {
        const { vivas } = await lerPastas(tx);
        const lido = await lerLacoTx(tx, id);
        const novo = subir(lido.laco, agora.toISOString(), { estado: 'ativo', ocultoAte: null, desfeitoEm: null });
        return { resultado: anexarPasta(novo, new Map(vivas.map((p) => [p.id, p]))), gravacoes: [gravarLaco(lido, novo)] };
      });
    },

    async criarPasta(nomeBruto: string): Promise<PastaMcp> {
      return escrever(async (tx, agora) => {
        const { vivas } = await lerPastas(tx);
        const erro = erroNomePasta(vivas, nomeBruto);
        if (erro) throw new Error(erro);
        const validacao = validarNomePasta(nomeBruto, []);
        const agoraIso = agora.toISOString();
        const pasta: Pasta = { id: randomUUID(), nome: validacao.ok ? validacao.nome : '', ordem: null, createdAt: agoraIso, updatedAt: agoraIso, deletedAt: null };
        return {
          resultado: { id: pasta.id, nome: pasta.nome, ordem: null, lacosAtivos: 0, createdAt: agoraIso, updatedAt: agoraIso },
          gravacoes: [{ ref: pastasCol.doc(pasta.id), dados: pastaParaGravar(pasta) }],
        };
      });
    },

    async renomearPasta(ref: string, nomeBruto: string) {
      return escrever(async (tx, agora) => {
        const { vivas, apagadas } = await lerPastas(tx);
        const pasta = resolverEm(vivas, apagadas, ref);
        const { vivos } = await lacosDaPasta(tx, pasta.id);
        const lacosAtivos = vivos.filter(({ remoto }) => deRemoto(remoto).estado === 'ativo').length;
        const erro = erroNomePasta(vivas, nomeBruto, pasta.id);
        if (erro) throw new Error(erro);
        const validacao = validarNomePasta(nomeBruto, []);
        const nome = validacao.ok ? validacao.nome : pasta.nome;
        const agoraIso = agora.toISOString();
        return {
          resultado: { id: pasta.id, nome, nomeAnterior: pasta.nome, ordem: pasta.ordem ?? null, lacosAtivos, createdAt: pasta.createdAt, updatedAt: agoraIso },
          gravacoes: [{ ref: pastasCol.doc(pasta.id), dados: pastaParaGravar({ ...pasta, nome, updatedAt: agoraIso }) }],
        };
      });
    },

    /** Pasta com deletedAt, cada vínculo dela com pastaId null (como pastasContaService) e o laço com versão nova. Nunca apaga laço. */
    async apagarPasta(ref: string) {
      return escrever(async (tx, agora) => {
        const { vivas, apagadas } = await lerPastas(tx);
        const pasta = resolverEm(vivas, apagadas, ref);
        const { vinculoIds, vivos } = await lacosDaPasta(tx, pasta.id);
        const agoraIso = agora.toISOString();
        const vivosPorId = new Map(vivos.map((v) => [v.remoto.id, v]));
        const gravacoes: Gravacao[] = [{ ref: pastasCol.doc(pasta.id), dados: pastaParaGravar({ ...pasta, updatedAt: agoraIso, deletedAt: agoraIso }) }];
        let devolvidos = 0;
        for (const lacoId of vinculoIds) {
          const vivo = vivosPorId.get(lacoId);
          if (vivo) {
            // Como o SQLite: o laço sobe updatedAt e syncVersion para o PC adotar a saída da pasta.
            devolvidos += 1;
            const lido: LacoLido = { laco: lacoDeRemoto(vivo.remoto, null), imagem: vivo.remoto.imagem, ref: vivo.ref };
            gravacoes.push(gravarLaco(lido, subir(lido.laco, agoraIso, {})));
          }
          gravacoes.push({ ref: vinculosCol.doc(lacoId), dados: { pastaId: null, updatedAt: agoraIso, deletedAt: null } });
        }
        return { resultado: { pastaApagada: { id: pasta.id, nome: pasta.nome }, lacosDevolvidosParaSemPasta: devolvidos }, gravacoes };
      });
    },

    async moverLacoParaPasta(lacoId: string, pastaRef: string | null) {
      return escrever<{ mudou: boolean; laco: LacoMcp }>(async (tx, agora) => {
        const { vivas, apagadas } = await lerPastas(tx);
        const mapa = new Map(vivas.map((p) => [p.id, p]));
        const pastaId = pastaRef === null ? null : resolverEm(vivas, apagadas, pastaRef).id;
        const lido = await lerLacoTx(tx, lacoId, undefined, `Laco nao encontrado: ${lacoId}. Use listar_lacos para conferir o id.`);
        const troca = trocarPasta(lido, mapa, pastaId, agora.toISOString());
        return troca
          ? { resultado: { mudou: true, laco: anexarPasta(troca.laco, mapa) }, gravacoes: troca.gravacoes }
          : { resultado: { mudou: false, laco: anexarPasta(lido.laco, mapa) }, gravacoes: [] };
      });
    },
  };
}
