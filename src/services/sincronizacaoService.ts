import {
  collection, connectFirestoreEmulator, doc, getDocsFromServer, getFirestore, onSnapshot, runTransaction,
} from 'firebase/firestore';
import { connectStorageEmulator, deleteObject, getBytes, getStorage, ref, uploadBytes } from 'firebase/storage';
import { normalizarListaTags } from '../contracts/tags';
import type { Laco } from '../contracts/laco';
import { obterAppDaConta, usarEmulador } from './contaService';
import type { Pasta } from '../contracts/pastas';
import { tagMaisNova, type TagCadastrada } from '../contracts/cadastroTags';
import { tagDeRemoto, tagParaRemoto, tagRemotaSchema } from './tagsContaService';
import {
  pastaDeRemoto, pastaParaRemoto, pastaRemotaSchema, vinculoMaisNovo, vinculoRemotoSchema,
  type VinculoRemoto,
} from './pastasContaService';
import {
  tauriAplicarLacoRemoto, tauriAplicarPastaRemota, tauriAplicarVinculoRemoto, tauriLerImagemSincronizacao,
  tauriListarParaSincronizar, tauriListarPastasParaSincronizar, tauriSalvarImagem, type VinculoLocal,
} from './tauriBridge';

import { deRemoto, deveEnviar, lerRemoto, paraRemoto, remotoSchema, type ImagemRemota } from '../contracts/remoto';

export { deRemoto, paraRemoto, remotoSchema, type ImagemRemota };


export const tiposImagem: Readonly<Record<string, string>> = {
  png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif', svg: 'image/svg+xml',
  tif: 'image/tiff', tiff: 'image/tiff', jfif: 'image/jpeg', apng: 'image/apng', heic: 'image/heic',
};
let emuladoresConectados = false;

export function recursos(uid: string) {
  const app = obterAppDaConta(uid);
  const banco = getFirestore(app);
  const storage = getStorage(app);
  // O SDK insiste por até 10 min antes de rejeitar o envio; 20 s deixa a falha visível logo.
  storage.maxUploadRetryTime = 20_000;
  if (usarEmulador && !emuladoresConectados) {
    connectFirestoreEmulator(banco, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    emuladoresConectados = true;
  }
  return { banco, storage };
}

export function acompanharRemotos(uid: string, aoMudar: () => void, aoFalhar: (erro: unknown) => void) {
  const { banco } = recursos(uid);
  return onSnapshot(collection(banco, 'usuarios', uid, 'lembretes'), { includeMetadataChanges: true }, (snapshot) => {
    if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites && snapshot.docChanges().length > 0) aoMudar();
  }, aoFalhar);
}


function referenciaImagem(storage: ReturnType<typeof getStorage>, uid: string, id: string, imagem: ImagemRemota) {
  return ref(storage, `usuarios/${uid}/lembretes/${id}/imagens/${imagem.id}`);
}

async function imagemParaEnviar(local: Laco, anterior?: ImagemRemota | null) {
  if (!local.imagemUrl || local.deletedAt) return { imagem: null, arquivo: null };
  const caminho = decodeURIComponent(new URL(local.imagemUrl).pathname).replaceAll('\\', '/');
  const nome = caminho.split('/').at(-1) ?? '';
  const extensao = nome.split('.').at(-1)?.toLowerCase() ?? '';
  const tipo = tiposImagem[extensao];
  if (!tipo) throw new Error(`Formato de imagem não reconhecido: ${extensao}`);
  const base64 = await tauriLerImagemSincronizacao(nome);
  const bytes = Uint8Array.from(atob(base64), (caractere) => caractere.charCodeAt(0));
  const resumo = await crypto.subtle.digest('SHA-256', bytes);
  const hash = Array.from(new Uint8Array(resumo), (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (anterior?.hash === hash) return { imagem: anterior, arquivo: null };
  return { imagem: { id: crypto.randomUUID(), hash, extensao }, arquivo: { bytes, tipo } };
}

async function salvarImagemBaixada(arquivo: ArrayBuffer, extensao: string): Promise<string> {
  const bytes = new Uint8Array(arquivo);
  let binario = '';
  for (let inicio = 0; inicio < bytes.length; inicio += 8192) {
    binario += String.fromCharCode(...bytes.subarray(inicio, inicio + 8192));
  }
  return tauriSalvarImagem(`anexo.${extensao}`, `data:${tiposImagem[extensao]};base64,${btoa(binario)}`);
}

export async function sincronizarLembretes(uid: string, signal: AbortSignal) {
  const { banco, storage } = recursos(uid);
  const colecao = collection(banco, 'usuarios', uid, 'lembretes');
  const [locais, resultado] = await Promise.all([tauriListarParaSincronizar(uid), getDocsFromServer(colecao)]);
  const remotos = new Map(resultado.docs.map((item) => [item.id, lerRemoto(item.id, item.data())]));
  const porId = new Map(locais.map((laco) => [laco.id, laco]));
  let precisaRepetir = false;
  let falhas = 0;
  for (const id of new Set([...porId.keys(), ...remotos.keys()])) {
    signal.throwIfAborted();
    obterAppDaConta(uid);
    const local = porId.get(id);
    const remoto = remotos.get(id);
    try {
      if (local && deveEnviar(local, remoto)) {
        const { imagem, arquivo } = await imagemParaEnviar(local, remoto?.imagem);
        const paraGravar = paraRemoto(local, imagem);
        const novoAnexo = imagem && arquivo ? referenciaImagem(storage, uid, id, imagem) : null;
        signal.throwIfAborted();
        if (novoAnexo && arquivo) await uploadBytes(novoAnexo, arquivo.bytes, { contentType: arquivo.tipo });
        const documento = doc(colecao, id);
        const gravou = await runTransaction(banco, async (transacao) => {
          signal.throwIfAborted();
          obterAppDaConta(uid);
          const atual = await transacao.get(documento);
          if (atual.data()?.revisao !== remoto?.revisao) return false;
          transacao.set(documento, paraGravar);
          return true;
        });
        const remover = gravou && remoto?.imagem && remoto.imagem.id !== imagem?.id
          ? referenciaImagem(storage, uid, id, remoto.imagem)
          : !gravou ? novoAnexo : null;
        if (remover) await deleteObject(remover).catch((erro: unknown) => console.warn('Falha na limpeza do anexo sincronizado', erro));
        precisaRepetir ||= !gravou;
      } else if (remoto && (!local || (!local.deletedAt && remoto.deletedAt)
        || (local.updatedAt !== remoto.updatedAt || local.syncVersion !== remoto.syncVersion) && !local.deletedAt)) {
        const { imagem } = remoto;
        const dados = deRemoto(remoto);
        const imagemUrl = imagem && !remoto.deletedAt
          ? await salvarImagemBaixada(await getBytes(referenciaImagem(storage, uid, id, imagem)), imagem.extensao)
          : null;
        signal.throwIfAborted();
        obterAppDaConta(uid);
        const aplicou = await tauriAplicarLacoRemoto(uid, { ...dados, ordem: dados.ordem ?? null, tags: normalizarListaTags(dados.tags), imagemUrl, notificadoEm: null }, local);
        precisaRepetir ||= !aplicou;
      }
    } catch (erro) {
      signal.throwIfAborted();
      falhas++;
      console.warn('Não foi possível sincronizar um lembrete', erro);
    }
  }
  // Pastas e vínculos depois dos laços: o vínculo da conta só entra em laço que já existe no PC.
  const pastas = await sincronizarPastas(uid, signal);
  // Cadastro de tags por último: não depende dos laços nem das pastas.
  const tags = await sincronizarTags(uid, signal);
  return {
    precisaRepetir: precisaRepetir || pastas.precisaRepetir || tags.precisaRepetir,
    falhas: falhas + pastas.falhas + tags.falhas,
  };
}

/** O que sobe e o que desce de pasta: mais novo vence, empate fica com o que já está aplicado. */
export function planejarPastas(locais: Pasta[], remotas: Map<string, Pasta>) {
  const porId = new Map(locais.map((pasta) => [pasta.id, pasta]));
  const enviar: Pasta[] = [];
  const aplicar: Pasta[] = [];
  for (const id of new Set([...porId.keys(), ...remotas.keys()])) {
    const local = porId.get(id);
    const remota = remotas.get(id);
    if (local && vinculoMaisNovo(local, remota)) enviar.push(local);
    else if (remota && vinculoMaisNovo(remota, local)) aplicar.push(remota);
  }
  return { enviar, aplicar };
}

/** Vínculo apagado na conta vale como Sem pasta. */
export function vinculoDaConta(lacoId: string, remoto: VinculoRemoto): VinculoLocal {
  return { lacoId, pastaId: remoto.deletedAt ? null : remoto.pastaId, atualizadoEm: remoto.updatedAt };
}

/** Mesmo critério das pastas; Sem pasta sem documento na conta não precisa subir. */
export function planejarVinculos(locais: VinculoLocal[], remotos: Map<string, VinculoLocal>) {
  const porId = new Map(locais.map((vinculo) => [vinculo.lacoId, vinculo]));
  const enviar: VinculoLocal[] = [];
  const aplicar: VinculoLocal[] = [];
  for (const id of new Set([...porId.keys(), ...remotos.keys()])) {
    const local = porId.get(id);
    const remoto = remotos.get(id);
    const dataLocal = local && { updatedAt: local.atualizadoEm };
    const dataRemota = remoto && { updatedAt: remoto.atualizadoEm };
    if (local && (remoto || local.pastaId) && vinculoMaisNovo(dataLocal!, dataRemota)) enviar.push(local);
    else if (remoto && vinculoMaisNovo(dataRemota!, dataLocal)) aplicar.push(remoto);
  }
  return { enviar, aplicar };
}

function lerColecao<T>(docs: { id: string; data: () => unknown }[], ler: (id: string, dados: unknown) => T) {
  const saida = new Map<string, T>();
  for (const item of docs) {
    try {
      saida.set(item.id, ler(item.id, item.data()));
    } catch (erro) {
      console.warn('Documento de pasta inválido na conta', item.id, erro);
    }
  }
  return saida;
}

/** Só grava se o documento da conta não ficou mais novo entre a leitura e a escrita. */
function gravarNaContaSeMaisNovo(
  banco: ReturnType<typeof recursos>['banco'], referencia: ReturnType<typeof doc>, updatedAt: string, dados: object,
) {
  return runTransaction(banco, async (transacao) => {
    const atual = await transacao.get(referencia);
    const dataAtual = atual.data()?.updatedAt;
    if (typeof dataAtual === 'string' && !vinculoMaisNovo({ updatedAt }, { updatedAt: dataAtual })) return false;
    transacao.set(referencia, dados);
    return true;
  });
}

async function sincronizarPastas(uid: string, signal: AbortSignal) {
  const { banco } = recursos(uid);
  const colecaoPastas = collection(banco, 'usuarios', uid, 'pastas');
  const colecaoVinculos = collection(banco, 'usuarios', uid, 'lembretes_pasta');
  const [locais, docsPastas, docsVinculos] = await Promise.all([
    tauriListarPastasParaSincronizar(uid), getDocsFromServer(colecaoPastas), getDocsFromServer(colecaoVinculos),
  ]);
  const remotas = lerColecao(docsPastas.docs, (id, dados) => pastaDeRemoto(id, pastaRemotaSchema.parse(dados)));
  const vinculos = lerColecao(docsVinculos.docs, (id, dados) => vinculoDaConta(id, vinculoRemotoSchema.parse(dados)));
  const planoPastas = planejarPastas(locais.pastas, remotas);
  const planoVinculos = planejarVinculos(locais.vinculos, vinculos);
  let precisaRepetir = false;
  let falhas = 0;
  const tentar = async (passo: () => Promise<boolean>) => {
    signal.throwIfAborted();
    obterAppDaConta(uid);
    try {
      precisaRepetir = !(await passo()) || precisaRepetir;
    } catch (erro) {
      signal.throwIfAborted();
      falhas++;
      console.warn('Não foi possível sincronizar uma pasta', erro);
    }
  };
  const gravarSeMaisNovo = (referencia: ReturnType<typeof doc>, updatedAt: string, dados: object) =>
    gravarNaContaSeMaisNovo(banco, referencia, updatedAt, dados);
  for (const pasta of planoPastas.aplicar) await tentar(async () => {
    await tauriAplicarPastaRemota(uid, pasta);
    return true;
  });
  for (const pasta of planoPastas.enviar) {
    await tentar(() => gravarSeMaisNovo(doc(colecaoPastas, pasta.id), pasta.updatedAt, pastaParaRemoto(pasta)));
  }
  for (const vinculo of planoVinculos.aplicar) await tentar(async () => {
    await tauriAplicarVinculoRemoto(uid, vinculo);
    return true;
  });
  for (const { lacoId, pastaId, atualizadoEm } of planoVinculos.enviar) {
    const dados = vinculoRemotoSchema.parse({ pastaId, updatedAt: atualizadoEm, deletedAt: null });
    await tentar(() => gravarSeMaisNovo(doc(colecaoVinculos, lacoId), atualizadoEm, dados));
  }
  return { precisaRepetir, falhas };
}

/** O que sobe e o que desce do cadastro de tags: mais novo por updatedAt vence, empate fica com o aplicado. */
export function planejarTags(locais: TagCadastrada[], remotas: Map<string, TagCadastrada>) {
  const porChave = new Map(locais.map((tag) => [tag.chave, tag]));
  const enviar: TagCadastrada[] = [];
  const aplicar: TagCadastrada[] = [];
  for (const chave of new Set([...porChave.keys(), ...remotas.keys()])) {
    const local = porChave.get(chave);
    const remota = remotas.get(chave);
    if (local && tagMaisNova(local, remota)) enviar.push(local);
    else if (remota && tagMaisNova(remota, local)) aplicar.push(remota);
  }
  return { enviar, aplicar };
}

/** Ponte dos comandos de tag da sincronia, fora do tauriBridge para não pesar no boot. */
async function invocarTauri<T>(comando: string, args: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(comando, args);
}

async function sincronizarTags(uid: string, signal: AbortSignal) {
  const { banco } = recursos(uid);
  const colecao = collection(banco, 'usuarios', uid, 'tags');
  const [locais, docs] = await Promise.all([
    invocarTauri<TagCadastrada[]>('listar_tags_para_sincronizar', { uid }), getDocsFromServer(colecao),
  ]);
  const remotas = new Map<string, TagCadastrada>();
  for (const item of docs.docs) {
    const lido = tagRemotaSchema.safeParse(item.data());
    const tag = lido.success ? tagDeRemoto(item.id, lido.data) : null;
    if (tag) remotas.set(item.id, tag);
    else console.warn('Documento de tag inválido na conta', item.id);
  }
  // Linha local fora da forma da conta (data vazia, nome longo) fica no PC e não trava o resto.
  const validas = locais.filter((tag) => tagRemotaSchema.safeParse(tag).success);
  const plano = planejarTags(validas, remotas);
  let precisaRepetir = false;
  let falhas = 0;
  const tentar = async (passo: () => Promise<boolean>) => {
    signal.throwIfAborted();
    obterAppDaConta(uid);
    try {
      precisaRepetir = !(await passo()) || precisaRepetir;
    } catch (erro) {
      signal.throwIfAborted();
      falhas++;
      console.warn('Não foi possível sincronizar uma tag', erro);
    }
  };
  for (const tag of plano.aplicar) await tentar(async () => {
    await invocarTauri<boolean>('aplicar_tag_remota', { uid, tag });
    return true;
  });
  for (const tag of plano.enviar) {
    await tentar(() => gravarNaContaSeMaisNovo(banco, doc(colecao, tag.chave), tag.updatedAt, tagParaRemoto(tag)));
  }
  return { precisaRepetir, falhas };
}
