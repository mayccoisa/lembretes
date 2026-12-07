import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { deleteObject, getBlob, ref, uploadBytes } from 'firebase/storage';
import type { Laco } from '../contracts/laco';
import { publicarEstadoFonteWeb, registrarNovaTentativaFonteWeb } from './estadoFonteWeb';
import { definirArmazemLacos } from './localStoreFallback';
import {
  encerrarPastasConta, estadoPastasConta, gravarVinculoSeMudou, iniciarPastasConta, pastaIdDoLaco, tentarPastasPendentes,
} from './pastasContaService';
import { gravarTagsEmUso } from './tagsEmUsoService';
import { encerrarTagsConta, estadoTagsConta, iniciarTagsConta, tentarTagsPendentes } from './tagsContaService';
import { lerCadastroLocal } from './cadastroTagsService';
import { normalizarListaTags } from '../contracts/tags';
import { deRemoto, paraRemoto, recursos, remotoSchema, tiposImagem, type ImagemRemota } from './sincronizacaoService';

/**
 * Fonte dos laços no mural web: o Firestore e o Storage da conta logada, no mesmo
 * modelo usuarios/{uid}/lembretes que a sincronização do app nativo já usa.
 * A regra de negócio (criar, editar, desfazer) é a mesma do armazém local; aqui só
 * muda onde a lista mora.
 *
 * Toda alteração entra primeiro na fila de pendentes, guardada no localStorage, e só
 * sai dela quando o Firestore confirma. O laço grava antes do anexo: se a imagem não
 * subir, o texto e os campos já estão na conta e a falha fica visível no cartão e no selo.
 */
interface AnexoConhecido {
  imagem: ImagemRemota;
  url: string;
}

interface PendenteGuardado {
  laco: Laco;
  imagem: ImagemRemota | null;
}

interface FonteAtiva {
  uid: string;
  cache: Map<string, Laco>;
  anexos: Map<string, AnexoConhecido>;
  pendentes: Map<string, Laco>;
  imagensComFalha: Set<string>;
  gravacoesComFalha: Set<string>;
  carregada: boolean;
  pronto: Promise<void>;
  cancelar: () => void;
}

/** O anexo não subiu, mas o laço já está gravado. */
class FalhaAnexo extends Error {}

let fonte: FonteAtiva | null = null;
const ouvintes = new Set<() => void>();

function avisar(): void {
  for (const ouvinte of ouvintes) ouvinte();
}

export function assinarFonteWeb(aoMudar: () => void): () => void {
  ouvintes.add(aoMudar);
  return () => {
    ouvintes.delete(aoMudar);
  };
}

export function fonteWebAtiva(): boolean {
  return fonte !== null;
}

export async function aguardarFonteWeb(): Promise<boolean> {
  if (!fonte) return false;
  await fonte.pronto;
  return true;
}

export function dataUrlParaBytes(dataUrl: string): { bytes: Uint8Array<ArrayBuffer>; tipo: string; extensao: string } {
  const virgula = dataUrl.indexOf(',');
  const cabecalho = dataUrl.slice(5, virgula);
  const tipo = cabecalho.split(';')[0] || 'image/png';
  const corpo = dataUrl.slice(virgula + 1);
  const bytes = cabecalho.includes(';base64')
    ? Uint8Array.from(atob(corpo), (caractere) => caractere.charCodeAt(0))
    : new Uint8Array(new TextEncoder().encode(decodeURIComponent(corpo)));
  const extensao = Object.keys(tiposImagem).find((chave) => tiposImagem[chave] === tipo);
  if (!extensao) throw new Error(`Formato de imagem não reconhecido: ${tipo}`);
  return { bytes, tipo, extensao };
}

async function resumoSha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const resumo = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(resumo), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function caminhoAnexo(uid: string, lacoId: string, imagem: ImagemRemota): string {
  return `usuarios/${uid}/lembretes/${lacoId}/imagens/${imagem.id}`;
}

export function chavePendentesWeb(uid: string): string {
  return `lembretes:pendentes-web:${uid}`;
}

function guardarPendentes(ativa: FonteAtiva): boolean {
  const lista: PendenteGuardado[] = [...ativa.pendentes.values()]
    .map((laco) => ({ laco, imagem: ativa.anexos.get(laco.id)?.imagem ?? null }));
  try {
    if (lista.length === 0) localStorage.removeItem(chavePendentesWeb(ativa.uid));
    else localStorage.setItem(chavePendentesWeb(ativa.uid), JSON.stringify(lista));
    return true;
  } catch (erro) {
    console.warn('Não foi possível guardar a alteração pendente neste navegador', erro);
    return false;
  }
}

function lerPendentes(uid: string): PendenteGuardado[] {
  try {
    const bruto = localStorage.getItem(chavePendentesWeb(uid));
    const lido: unknown = bruto ? JSON.parse(bruto) : [];
    return Array.isArray(lido) ? lido.filter((item): item is PendenteGuardado => Boolean(item?.laco?.id)) : [];
  } catch {
    return [];
  }
}

const esperasEnvio = new Set<() => void>();

/**
 * Resolve quando o laço sai da fila de pendentes (gravado na conta, anexo incluído) e
 * rejeita quando a gravação ou o anexo falha. Sem fonte web ativa, rejeita na hora.
 */
export function aguardarEnvio(lacoId: string): Promise<void> {
  return new Promise<void>((resolver, rejeitar) => {
    const conferir = (): boolean => {
      const ativa = fonte;
      if (!ativa) {
        rejeitar(new Error('A conta não está aberta neste aparelho.'));
        return true;
      }
      if (ativa.imagensComFalha.has(lacoId) || ativa.gravacoesComFalha.has(lacoId)) {
        rejeitar(new Error('Não foi possível enviar o laço para a conta.'));
        return true;
      }
      if (!ativa.pendentes.has(lacoId)) {
        resolver();
        return true;
      }
      return false;
    };
    if (conferir()) return;
    const espera = () => {
      if (conferir()) esperasEnvio.delete(espera);
    };
    esperasEnvio.add(espera);
  });
}

function publicar(ativa: FonteAtiva): void {
  if (fonte !== ativa) return;
  for (const espera of [...esperasEnvio]) espera();
  const pastas = estadoPastasConta();
  const tags = estadoTagsConta();
  publicarEstadoFonteWeb({
    pendentes: ativa.pendentes.size + pastas.pendentes + tags.pendentes,
    imagensComFalha: new Set(ativa.imagensComFalha),
    gravacaoFalhou: ativa.gravacoesComFalha.size > 0 || pastas.falhou || tags.falhou,
  });
}

async function enviar(ativa: FonteAtiva, laco: Laco): Promise<void> {
  const { banco, storage } = recursos(ativa.uid);
  const referencia = doc(collection(banco, 'usuarios', ativa.uid, 'lembretes'), laco.id);
  const conhecido = ativa.anexos.get(laco.id);
  const semImagem = !laco.imagemUrl || Boolean(laco.deletedAt);
  const imagemNova = !semImagem && conhecido?.url !== laco.imagemUrl && laco.imagemUrl!.startsWith('data:');
  const imagemAtual = semImagem ? null : conhecido?.imagem ?? null;

  // 1. O laço primeiro, com a imagem que a conta já tem: texto e campos não esperam o anexo.
  await setDoc(referencia, paraRemoto(laco, imagemAtual));
  // A pasta mora fora do documento do laço (lembretes_pasta), que os clientes antigos não tocam.
  if (!laco.deletedAt) await gravarVinculoSeMudou(laco.id, laco.pastaId, laco.updatedAt);
  if (semImagem && conhecido) {
    ativa.anexos.delete(laco.id);
    await deleteObject(ref(storage, caminhoAnexo(ativa.uid, laco.id, conhecido.imagem)))
      .catch((erro: unknown) => console.warn('Falha na limpeza do anexo antigo', erro));
  }
  if (!imagemNova) return;

  // 2. O anexo novo, e só depois a referência dele no laço.
  // Conta trocada ou sessão encerrada no meio: a pendência segue guardada para a próxima vez.
  if (fonte !== ativa) throw new Error('A sessão do mural foi encerrada.');
  let imagem: ImagemRemota;
  try {
    const { bytes, tipo, extensao } = dataUrlParaBytes(laco.imagemUrl!);
    imagem = { id: crypto.randomUUID(), hash: await resumoSha256(bytes), extensao };
    await uploadBytes(ref(storage, caminhoAnexo(ativa.uid, laco.id, imagem)), bytes, { contentType: tipo });
  } catch (erro) {
    throw new FalhaAnexo(erro instanceof Error ? erro.message : String(erro));
  }
  ativa.anexos.set(laco.id, { imagem, url: laco.imagemUrl! });
  await setDoc(referencia, paraRemoto(laco, imagem));
  if (conhecido && conhecido.imagem.id !== imagem.id) {
    await deleteObject(ref(storage, caminhoAnexo(ativa.uid, laco.id, conhecido.imagem)))
      .catch((erro: unknown) => console.warn('Falha na limpeza do anexo antigo', erro));
  }
}

async function salvar(ativa: FonteAtiva, laco: Laco): Promise<void> {
  ativa.pendentes.set(laco.id, laco);
  if (!guardarPendentes(ativa)) ativa.gravacoesComFalha.add(laco.id);
  publicar(ativa);
  try {
    await enviar(ativa, laco);
    if (ativa.pendentes.get(laco.id) !== laco) return;
    ativa.pendentes.delete(laco.id);
    ativa.imagensComFalha.delete(laco.id);
    ativa.gravacoesComFalha.delete(laco.id);
    guardarPendentes(ativa);
  } catch (erro) {
    if (ativa.pendentes.get(laco.id) !== laco) return;
    console.warn('Não foi possível salvar o laço na conta', erro);
    if (erro instanceof FalhaAnexo) ativa.imagensComFalha.add(laco.id);
    else ativa.gravacoesComFalha.add(laco.id);
  }
  publicar(ativa);
}

function tentarPendentes(ativa: FonteAtiva): void {
  for (const laco of [...ativa.pendentes.values()]) void salvar(ativa, laco);
}

async function baixarAnexo(ativa: FonteAtiva, lacoId: string, imagem: ImagemRemota): Promise<void> {
  const { storage } = recursos(ativa.uid);
  const arquivo = await getBlob(ref(storage, caminhoAnexo(ativa.uid, lacoId, imagem)));
  if (fonte !== ativa) return;
  const url = URL.createObjectURL(arquivo);
  ativa.anexos.set(lacoId, { imagem, url });
  const laco = ativa.cache.get(lacoId);
  if (laco && !laco.imagemUrl?.startsWith('data:')) ativa.cache.set(lacoId, { ...laco, imagemUrl: url });
  avisar();
}

export function iniciarFonteWeb(uid: string): Promise<void> {
  if (fonte?.uid === uid) return fonte.pronto;
  encerrarFonteWeb();
  const { banco } = recursos(uid);
  let resolver: () => void = () => {};
  let rejeitar: (erro: unknown) => void = () => {};
  const ativa: FonteAtiva = {
    uid,
    cache: new Map(),
    anexos: new Map(),
    pendentes: new Map(),
    imagensComFalha: new Set(),
    gravacoesComFalha: new Set(),
    carregada: false,
    pronto: new Promise<void>((ok, falha) => {
      resolver = ok;
      rejeitar = falha;
    }),
    cancelar: () => {},
  };
  ativa.pronto.catch(() => {});
  fonte = ativa;

  // O que ficou pendente de uma sessão anterior volta para a tela e para a fila.
  for (const { laco, imagem } of lerPendentes(uid)) {
    // A URL blob: da sessão anterior morreu; a imagem que a conta já tem é baixada de novo.
    const urlPerdida = Boolean(laco.imagemUrl && !laco.imagemUrl.startsWith('data:'));
    if (imagem) ativa.anexos.set(laco.id, { imagem, url: laco.imagemUrl ?? '' });
    ativa.pendentes.set(laco.id, laco);
    ativa.cache.set(laco.id, urlPerdida ? { ...laco, imagemUrl: null } : laco);
    if (imagem && urlPerdida) {
      void baixarAnexo(ativa, laco.id, imagem).catch((erro: unknown) => console.warn('Falha ao baixar o anexo', erro));
    }
  }

  definirArmazemLacos({
    ler: () => [...ativa.cache.values()],
    gravar: (lacos) => {
      for (const laco of lacos) {
        if (ativa.cache.get(laco.id) === laco) continue;
        ativa.cache.set(laco.id, laco);
        void salvar(ativa, laco);
      }
    },
  });
  registrarNovaTentativaFonteWeb(() => {
    if (fonte !== ativa) return;
    tentarPendentes(ativa);
    tentarPastasPendentes();
    tentarTagsPendentes();
  });
  void iniciarPastasConta(uid, {
    aoMudar: () => {
      if (fonte !== ativa) return;
      publicar(ativa);
      avisar();
    },
    aoMudarVinculos: (lacoIds) => {
      if (fonte !== ativa) return;
      for (const id of lacoIds) {
        const laco = ativa.cache.get(id);
        // Alteração local ainda não confirmada vence o que vem da conta.
        if (!laco || ativa.pendentes.has(id)) continue;
        const pastaId = pastaIdDoLaco(id);
        if ((laco.pastaId ?? null) !== pastaId) ativa.cache.set(id, { ...laco, pastaId });
      }
      avisar();
    },
  }).catch((erro: unknown) => console.warn('Falha ao abrir as pastas da conta', erro));
  // Cadastro de tags: a loja useCadastroTags relê pelo avisar() da fonte web.
  void iniciarTagsConta(uid, {
    aoMudar: () => {
      if (fonte !== ativa) return;
      publicar(ativa);
      avisar();
    },
  }, lerCadastroLocal).catch((erro: unknown) => console.warn('Falha ao abrir as tags da conta', erro));
  publicar(ativa);
  tentarPendentes(ativa);

  ativa.cancelar = onSnapshot(collection(banco, 'usuarios', uid, 'lembretes'), (snapshot) => {
    for (const mudanca of snapshot.docChanges()) {
      const id = mudanca.doc.id;
      // Alteração local ainda não confirmada vence o que vem da conta.
      if (ativa.pendentes.has(id)) continue;
      if (mudanca.type === 'removed') {
        ativa.cache.delete(id);
        continue;
      }
      const lido = remotoSchema.safeParse(mudanca.doc.data());
      if (!lido.success || lido.data.id !== id) continue;
      const { imagem } = lido.data;
      const dados = deRemoto(lido.data);
      const conhecido = ativa.anexos.get(id);
      let imagemUrl: string | null = null;
      if (imagem && !dados.deletedAt) {
        if (conhecido?.imagem.id === imagem.id) imagemUrl = conhecido.url;
        else void baixarAnexo(ativa, id, imagem).catch((erro: unknown) => console.warn('Falha ao baixar o anexo', erro));
      }
      ativa.cache.set(id, { ...dados, ordem: dados.ordem ?? null, tags: normalizarListaTags(dados.tags), imagemUrl, notificadoEm: null, pastaId: pastaIdDoLaco(id) });
    }
    ativa.carregada = true;
    gravarTagsEmUso([...ativa.cache.values()]);
    resolver();
    avisar();
  }, (erro) => {
    console.warn('Falha ao acompanhar os laços da conta', erro);
    rejeitar(erro);
  });
  return ativa.pronto;
}

export function encerrarFonteWeb(): void {
  if (!fonte) return;
  fonte.cancelar();
  encerrarPastasConta();
  encerrarTagsConta();
  for (const anexo of fonte.anexos.values()) {
    if (anexo.url.startsWith('blob:')) URL.revokeObjectURL(anexo.url);
  }
  fonte = null;
  definirArmazemLacos({ ler: () => [], gravar: () => {} });
  registrarNovaTentativaFonteWeb(null);
  publicarEstadoFonteWeb(null);
  avisar();
}
