/**
 * Cadastro de tags na conta (web com login): coleção usuarios/{uid}/tags/{chave}, no molde das
 * pastas. A gravação entra numa fila guardada por uid e só sai dela quando o Firestore confirma;
 * falha fica visível no estado. Carregado só por import dinâmico, junto da fonte web.
 */
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { z } from 'zod';
import {
  chaveTag,
  planejarRenomeCadastro,
  tagAoSalvar,
  tagMaisNova,
  tagsVivas,
  type TagCadastrada,
} from '../contracts/cadastroTags';
import { normalizarTag } from '../contracts/tagBase';
import { recursos } from './sincronizacaoService';

export const TAMANHO_MAXIMO_NOME_TAG_REMOTA = 24;
export const TAMANHO_MAXIMO_ICONE_TAG_REMOTA = 40;

const dataIso = z.string().refine((valor) => Number.isFinite(Date.parse(valor)));
export const tagRemotaSchema = z.object({
  nome: z.string().min(1).max(TAMANHO_MAXIMO_NOME_TAG_REMOTA),
  icone: z.string().min(1).max(TAMANHO_MAXIMO_ICONE_TAG_REMOTA).nullable(),
  createdAt: dataIso,
  updatedAt: dataIso,
  deletedAt: dataIso.nullable(),
});
export type TagRemota = z.infer<typeof tagRemotaSchema>;

export function tagParaRemoto(tag: TagCadastrada): TagRemota {
  return tagRemotaSchema.parse({
    nome: tag.nome,
    icone: tag.icone ?? null,
    createdAt: tag.createdAt,
    updatedAt: tag.updatedAt,
    deletedAt: tag.deletedAt ?? null,
  });
}

/** O id do documento é a chave; nome que não bate com a chave é descartado. */
export function tagDeRemoto(chave: string, remota: TagRemota): TagCadastrada | null {
  if (chaveTag(remota.nome) !== chave) return null;
  return { chave, ...remota, nome: normalizarTag(remota.nome) };
}

interface Ganchos {
  aoMudar: () => void;
}

interface Ativa {
  uid: string;
  tags: Map<string, TagCadastrada>;
  pendentes: Map<string, TagCadastrada>;
  falhas: Set<string>;
  ganchos: Ganchos;
  pronto: Promise<void>;
  cancelar: () => void;
}

let ativa: Ativa | null = null;

export function chavePendentesTags(uid: string): string {
  return `lembretes:tags-pendentes-web:${uid}`;
}

function guardar(estado: Ativa): boolean {
  try {
    const lista = [...estado.pendentes.values()];
    if (lista.length === 0) localStorage.removeItem(chavePendentesTags(estado.uid));
    else localStorage.setItem(chavePendentesTags(estado.uid), JSON.stringify(lista));
    return true;
  } catch (erro) {
    console.warn('Não foi possível guardar a tag pendente neste navegador', erro);
    return false;
  }
}

function lerGuardados(uid: string): TagCadastrada[] {
  try {
    const bruto = localStorage.getItem(chavePendentesTags(uid));
    const lido: unknown = bruto ? JSON.parse(bruto) : [];
    if (!Array.isArray(lido)) return [];
    return lido.filter(
      (item): item is TagCadastrada => typeof item?.chave === 'string' && typeof item?.nome === 'string'
    );
  } catch {
    return [];
  }
}

async function enviar(estado: Ativa, tag: TagCadastrada): Promise<void> {
  const { banco } = recursos(estado.uid);
  await setDoc(doc(collection(banco, 'usuarios', estado.uid, 'tags'), tag.chave), tagParaRemoto(tag));
}

async function salvar(estado: Ativa, tag: TagCadastrada): Promise<void> {
  estado.tags.set(tag.chave, tag);
  estado.pendentes.set(tag.chave, tag);
  if (!guardar(estado)) estado.falhas.add(tag.chave);
  estado.ganchos.aoMudar();
  try {
    await enviar(estado, tag);
    if (estado.pendentes.get(tag.chave) !== tag) return;
    estado.pendentes.delete(tag.chave);
    estado.falhas.delete(tag.chave);
    guardar(estado);
  } catch (erro) {
    if (estado.pendentes.get(tag.chave) !== tag) return;
    console.warn('Não foi possível salvar a tag na conta', erro);
    estado.falhas.add(tag.chave);
  }
  if (ativa === estado) estado.ganchos.aoMudar();
}

/**
 * O cadastro que este navegador guardou antes do login sobe para a conta quando é mais novo,
 * para o ícone escolhido sem conta não se perder. Apagada que a conta nunca viu não sobe.
 */
export function planejarSubidaLocal(
  locais: ReadonlyArray<TagCadastrada>,
  conta: ReadonlyMap<string, TagCadastrada>
): TagCadastrada[] {
  return locais.filter((local) => {
    if (!tagRemotaSchema.safeParse(local).success) return false;
    const remota = conta.get(local.chave);
    if (!remota) return !local.deletedAt;
    return tagMaisNova(local, remota);
  });
}

export function tentarTagsPendentes(): void {
  const estado = ativa;
  if (!estado) return;
  void estado.pronto
    .then(() => {
      if (ativa !== estado) return;
      for (const tag of [...estado.pendentes.values()]) void salvar(estado, tag);
    })
    .catch(() => {});
}

export function iniciarTagsConta(
  uid: string,
  ganchos: Ganchos,
  lerCadastroLocal: () => TagCadastrada[] = () => []
): Promise<void> {
  if (ativa?.uid === uid) {
    ativa.ganchos = ganchos;
    return ativa.pronto;
  }
  encerrarTagsConta();
  const { banco } = recursos(uid);
  let resolver: () => void = () => {};
  let rejeitar: (erro: unknown) => void = () => {};
  const estado: Ativa = {
    uid,
    tags: new Map(),
    pendentes: new Map(),
    falhas: new Set(),
    ganchos,
    pronto: new Promise<void>((ok, falha) => {
      resolver = ok;
      rejeitar = falha;
    }),
    cancelar: () => {},
  };
  estado.pronto.catch(() => {});
  ativa = estado;
  for (const tag of lerGuardados(uid)) {
    estado.pendentes.set(tag.chave, tag);
    estado.tags.set(tag.chave, tag);
  }

  estado.cancelar = onSnapshot(
    collection(banco, 'usuarios', uid, 'tags'),
    (snapshot) => {
      for (const mudanca of snapshot.docChanges()) {
        const chave = mudanca.doc.id;
        // Alteração local ainda não confirmada vence o que vem da conta.
        if (estado.pendentes.has(chave)) continue;
        if (mudanca.type === 'removed') {
          estado.tags.delete(chave);
          continue;
        }
        const lido = tagRemotaSchema.safeParse(mudanca.doc.data());
        const tag = lido.success ? tagDeRemoto(chave, lido.data) : null;
        if (tag) estado.tags.set(chave, tag);
      }
      resolver();
      if (ativa === estado) estado.ganchos.aoMudar();
    },
    (erro) => {
      console.warn('Falha ao acompanhar as tags da conta', erro);
      rejeitar(erro);
    }
  );
  // Primeiro reenvia a fila guardada; a subida do cadastro local vem depois, sem envio duplo.
  tentarTagsPendentes();
  void estado.pronto
    .then(() => {
      if (ativa !== estado) return;
      for (const tag of planejarSubidaLocal(lerCadastroLocal(), estado.tags)) void salvar(estado, tag);
    })
    .catch(() => {});
  return estado.pronto;
}

export function encerrarTagsConta(): void {
  if (!ativa) return;
  ativa.cancelar();
  ativa = null;
}

export function tagsContaAtiva(): boolean {
  return ativa !== null;
}

function exigirAtiva(): Ativa {
  if (!ativa) throw new Error('A conta não está aberta neste aparelho.');
  return ativa;
}

export async function listarTagsConta(): Promise<TagCadastrada[]> {
  const estado = exigirAtiva();
  await estado.pronto;
  return tagsVivas([...estado.tags.values()]);
}

export async function salvarTagConta(nome: string, icone: string | null): Promise<TagCadastrada> {
  const estado = exigirAtiva();
  await estado.pronto;
  const gravada = tagAoSalvar(estado.tags.get(chaveTag(nome)), nome, icone, new Date().toISOString());
  void salvar(estado, gravada);
  return gravada;
}

export async function renomearTagConta(de: string, para: string): Promise<void> {
  const estado = exigirAtiva();
  await estado.pronto;
  const plano = planejarRenomeCadastro([...estado.tags.values()], de, para, new Date().toISOString());
  const mudadas = plano.filter((tag) => estado.tags.get(tag.chave) !== tag);
  await Promise.all(mudadas.map((tag) => salvar(estado, tag)));
}

export async function apagarTagConta(nome: string): Promise<void> {
  const estado = exigirAtiva();
  await estado.pronto;
  const atual = estado.tags.get(chaveTag(nome));
  if (!atual || atual.deletedAt) return;
  const agora = new Date().toISOString();
  await salvar(estado, { ...atual, updatedAt: agora, deletedAt: agora });
}

export function estadoTagsConta(): { pendentes: number; falhou: boolean } {
  return { pendentes: ativa?.pendentes.size ?? 0, falhou: (ativa?.falhas.size ?? 0) > 0 };
}
