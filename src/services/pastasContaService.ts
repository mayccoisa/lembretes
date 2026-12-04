import { collection, doc, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { z } from 'zod';
import { normalizarPastaId, ordenarPastas, TAMANHO_MAXIMO_NOME_PASTA, type Pasta } from '../contracts/pastas';
import { recursos } from './sincronizacaoService';

/**
 * Pastas na conta (Firestore), em duas coleções irmãs do laço que os clientes v0.6.0 a
 * v0.8.0 nunca tocam: eles gravam o laço com setDoc sem merge e apagariam um campo de pasta
 * dentro dele.
 *   usuarios/{uid}/pastas/{pastaId}          = { nome, ordem, createdAt, updatedAt, deletedAt }
 *   usuarios/{uid}/lembretes_pasta/{lacoId}  = { pastaId, updatedAt, deletedAt }
 * Mesmo modelo da fonte web dos laços: toda alteração entra numa fila guardada no
 * localStorage por uid e só sai quando o Firestore confirma; falha vira estado visível.
 */
const dataIso = z.string().refine((valor) => Number.isFinite(Date.parse(valor)));
export const pastaRemotaSchema = z.object({
  nome: z.string().min(1).max(TAMANHO_MAXIMO_NOME_PASTA),
  ordem: z.string().max(200).nullable(),
  createdAt: dataIso, updatedAt: dataIso, deletedAt: dataIso.nullable(),
});
export const vinculoRemotoSchema = z.object({
  pastaId: z.string().min(1).max(200).nullable(),
  updatedAt: dataIso, deletedAt: dataIso.nullable(),
});
export type PastaRemota = z.infer<typeof pastaRemotaSchema>;
export type VinculoRemoto = z.infer<typeof vinculoRemotoSchema>;

export function pastaParaRemoto(pasta: Pasta): PastaRemota {
  return pastaRemotaSchema.parse({
    nome: pasta.nome, ordem: pasta.ordem ?? null,
    createdAt: pasta.createdAt, updatedAt: pasta.updatedAt, deletedAt: pasta.deletedAt ?? null,
  });
}

export function pastaDeRemoto(id: string, remota: PastaRemota): Pasta {
  return { id, ...remota };
}

/** Vínculo mais novo vence; empate fica com o que já está aplicado. */
export function vinculoMaisNovo(candidato: Pick<VinculoRemoto, 'updatedAt'>, atual?: Pick<VinculoRemoto, 'updatedAt'> | null): boolean {
  if (!atual) return true;
  return Date.parse(candidato.updatedAt) > Date.parse(atual.updatedAt);
}

interface Ganchos {
  /** Pastas ou fila mudaram: a tela relê e o selo de pendências se atualiza. */
  aoMudar: () => void;
  /** Vínculos vindos da conta mudaram para estes laços. */
  aoMudarVinculos: (lacoIds: string[]) => void;
}

interface Ativa {
  uid: string;
  pastas: Map<string, Pasta>;
  vinculos: Map<string, VinculoRemoto>;
  pendentes: Map<string, Pasta>;
  falhas: Set<string>;
  ganchos: Ganchos;
  pronto: Promise<void>;
  cancelar: () => void;
}

let ativa: Ativa | null = null;

export function chavePendentesPastas(uid: string): string {
  return `lembretes:pastas-pendentes-web:${uid}`;
}

function guardar(estado: Ativa): boolean {
  try {
    const lista = [...estado.pendentes.values()];
    if (lista.length === 0) localStorage.removeItem(chavePendentesPastas(estado.uid));
    else localStorage.setItem(chavePendentesPastas(estado.uid), JSON.stringify(lista));
    return true;
  } catch (erro) {
    console.warn('Não foi possível guardar a pasta pendente neste navegador', erro);
    return false;
  }
}

function lerGuardados(uid: string): Pasta[] {
  try {
    const bruto = localStorage.getItem(chavePendentesPastas(uid));
    const lido: unknown = bruto ? JSON.parse(bruto) : [];
    return Array.isArray(lido) ? lido.filter((item): item is Pasta => typeof item?.id === 'string' && typeof item?.nome === 'string') : [];
  } catch {
    return [];
  }
}

async function enviar(estado: Ativa, pasta: Pasta): Promise<void> {
  const { banco } = recursos(estado.uid);
  const referencia = doc(collection(banco, 'usuarios', estado.uid, 'pastas'), pasta.id);
  if (!pasta.deletedAt) {
    await setDoc(referencia, pastaParaRemoto(pasta));
    return;
  }
  // Apagar: a pasta e os vínculos dela no mesmo lote; nenhum laço é apagado.
  const lote = writeBatch(banco);
  lote.set(referencia, pastaParaRemoto(pasta));
  const vinculos = collection(banco, 'usuarios', estado.uid, 'lembretes_pasta');
  for (const [lacoId, vinculo] of estado.vinculos) {
    if (vinculo.pastaId !== pasta.id || vinculo.deletedAt) continue;
    lote.set(doc(vinculos, lacoId), { pastaId: null, updatedAt: pasta.updatedAt, deletedAt: null });
  }
  await lote.commit();
}

async function salvar(estado: Ativa, pasta: Pasta): Promise<void> {
  estado.pastas.set(pasta.id, pasta);
  estado.pendentes.set(pasta.id, pasta);
  if (!guardar(estado)) estado.falhas.add(pasta.id);
  estado.ganchos.aoMudar();
  try {
    await enviar(estado, pasta);
    if (estado.pendentes.get(pasta.id) !== pasta) return;
    estado.pendentes.delete(pasta.id);
    estado.falhas.delete(pasta.id);
    guardar(estado);
  } catch (erro) {
    if (estado.pendentes.get(pasta.id) !== pasta) return;
    console.warn('Não foi possível salvar a pasta na conta', erro);
    estado.falhas.add(pasta.id);
  }
  if (ativa === estado) estado.ganchos.aoMudar();
}

export function tentarPastasPendentes(): void {
  const estado = ativa;
  if (!estado) return;
  // Apagar espera os vínculos da conta para zerar todos no mesmo lote.
  void estado.pronto.then(() => {
    if (ativa !== estado) return;
    for (const pasta of [...estado.pendentes.values()]) void salvar(estado, pasta);
  }).catch(() => {});
}

export function iniciarPastasConta(uid: string, ganchos: Ganchos): Promise<void> {
  if (ativa?.uid === uid) {
    ativa.ganchos = ganchos;
    return ativa.pronto;
  }
  encerrarPastasConta();
  const { banco } = recursos(uid);
  let carregou = { pastas: false, vinculos: false };
  let resolver: () => void = () => {};
  let rejeitar: (erro: unknown) => void = () => {};
  const estado: Ativa = {
    uid, pastas: new Map(), vinculos: new Map(), pendentes: new Map(), falhas: new Set(), ganchos,
    pronto: new Promise<void>((ok, falha) => {
      resolver = ok;
      rejeitar = falha;
    }),
    cancelar: () => {},
  };
  estado.pronto.catch(() => {});
  ativa = estado;
  for (const pasta of lerGuardados(uid)) {
    estado.pendentes.set(pasta.id, pasta);
    estado.pastas.set(pasta.id, pasta);
  }
  const conferirPronto = () => {
    if (carregou.pastas && carregou.vinculos) resolver();
  };

  const pararPastas = onSnapshot(collection(banco, 'usuarios', uid, 'pastas'), (snapshot) => {
    for (const mudanca of snapshot.docChanges()) {
      const id = mudanca.doc.id;
      // Alteração local ainda não confirmada vence o que vem da conta.
      if (estado.pendentes.has(id)) continue;
      if (mudanca.type === 'removed') {
        estado.pastas.delete(id);
        continue;
      }
      const lido = pastaRemotaSchema.safeParse(mudanca.doc.data());
      if (lido.success) estado.pastas.set(id, pastaDeRemoto(id, lido.data));
    }
    carregou = { ...carregou, pastas: true };
    conferirPronto();
    if (ativa === estado) estado.ganchos.aoMudar();
  }, (erro) => {
    console.warn('Falha ao acompanhar as pastas da conta', erro);
    rejeitar(erro);
  });

  const pararVinculos = onSnapshot(collection(banco, 'usuarios', uid, 'lembretes_pasta'), (snapshot) => {
    const mudados: string[] = [];
    for (const mudanca of snapshot.docChanges()) {
      const id = mudanca.doc.id;
      if (mudanca.type === 'removed') {
        if (estado.vinculos.delete(id)) mudados.push(id);
        continue;
      }
      const lido = vinculoRemotoSchema.safeParse(mudanca.doc.data());
      if (!lido.success) continue;
      estado.vinculos.set(id, lido.data);
      mudados.push(id);
    }
    carregou = { ...carregou, vinculos: true };
    conferirPronto();
    if (ativa === estado && mudados.length > 0) estado.ganchos.aoMudarVinculos(mudados);
  }, (erro) => {
    console.warn('Falha ao acompanhar as pastas dos laços na conta', erro);
    rejeitar(erro);
  });

  estado.cancelar = () => {
    pararPastas();
    pararVinculos();
  };
  tentarPastasPendentes();
  return estado.pronto;
}

export function encerrarPastasConta(): void {
  if (!ativa) return;
  ativa.cancelar();
  ativa = null;
}

export function pastasContaAtiva(): boolean {
  return ativa !== null;
}

function exigirAtiva(): Ativa {
  if (!ativa) throw new Error('A conta não está aberta neste aparelho.');
  return ativa;
}

export async function listarPastasConta(): Promise<Pasta[]> {
  const estado = exigirAtiva();
  await estado.pronto;
  return ordenarPastas([...estado.pastas.values()]);
}

export function criarPastaConta(nome: string): Pasta {
  const estado = exigirAtiva();
  const agora = new Date().toISOString();
  const pasta: Pasta = { id: crypto.randomUUID(), nome, ordem: null, createdAt: agora, updatedAt: agora, deletedAt: null };
  void salvar(estado, pasta);
  return pasta;
}

function pastaViva(estado: Ativa, id: string): Pasta {
  const pasta = estado.pastas.get(id);
  if (!pasta || pasta.deletedAt) throw new Error('Pasta não encontrada.');
  return pasta;
}

export function renomearPastaConta(id: string, nome: string): Pasta {
  const estado = exigirAtiva();
  const renomeada: Pasta = { ...pastaViva(estado, id), nome, updatedAt: new Date().toISOString() };
  void salvar(estado, renomeada);
  return renomeada;
}

export async function apagarPastaConta(id: string): Promise<void> {
  const estado = exigirAtiva();
  await estado.pronto;
  const apagada: Pasta = { ...pastaViva(estado, id), updatedAt: new Date().toISOString(), deletedAt: new Date().toISOString() };
  await salvar(estado, apagada);
}

/** Pasta do laço na conta; sem vínculo é Sem pasta. */
export function pastaIdDoLaco(lacoId: string): string | null {
  const vinculo = ativa?.vinculos.get(lacoId);
  return vinculo && !vinculo.deletedAt ? vinculo.pastaId : null;
}

/**
 * Grava o vínculo quando difere do que a conta tem. Chamado pela fonte web dentro do envio
 * do laço, então a fila de pendentes do laço cobre a falha e a nova tentativa.
 */
export async function gravarVinculoSeMudou(lacoId: string, pastaIdBruto: unknown, updatedAt: string): Promise<void> {
  const estado = exigirAtiva();
  const pastaId = normalizarPastaId(pastaIdBruto);
  const atual = estado.vinculos.get(lacoId);
  if ((atual && !atual.deletedAt ? atual.pastaId : null) === pastaId) return;
  const { banco } = recursos(estado.uid);
  const vinculo: VinculoRemoto = { pastaId, updatedAt, deletedAt: null };
  await setDoc(doc(collection(banco, 'usuarios', estado.uid, 'lembretes_pasta'), lacoId), vinculo);
  if (ativa === estado) estado.vinculos.set(lacoId, vinculo);
}

export function estadoPastasConta(): { pendentes: number; falhou: boolean } {
  return { pendentes: ativa?.pendentes.size ?? 0, falhou: (ativa?.falhas.size ?? 0) > 0 };
}
