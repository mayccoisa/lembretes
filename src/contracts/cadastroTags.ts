/**
 * Cadastro das tags: guarda o ícone e as tags que ainda não estão em nenhum laço.
 * A tag escrita como #nome num laço continua nascendo sem cadastro; a página une as duas fontes.
 */
import { normalizarTag, semAcento } from './tagBase';
import { sugerirTags, temTag } from './tags';

export interface TagCadastrada {
  /** semAcento do nome normalizado: a mesma tag com e sem acento é uma só. */
  chave: string;
  nome: string;
  icone: string | null;
  createdAt: string;
  updatedAt: string;
  /** Apagar é soft delete, para a sincronização da fatia 2 enxergar a remoção. */
  deletedAt: string | null;
}

export interface ItemTagPagina {
  chave: string;
  nome: string;
  icone: string | null;
  /** Quantos laços usam a tag; zero é tag vazia. */
  total: number;
}

export function chaveTag(nome: string): string {
  return semAcento(normalizarTag(nome));
}

export function tagsVivas(cadastro: ReadonlyArray<TagCadastrada>): TagCadastrada[] {
  return cadastro.filter((tag) => !tag.deletedAt);
}

/** Mapa chave → ícone das tags vivas do cadastro, para o filtro e o cartão. */
export function iconesPorChave(cadastro: ReadonlyArray<TagCadastrada>): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const tag of tagsVivas(cadastro)) if (tag.icone) mapa.set(tag.chave, tag.icone);
  return mapa;
}

/** Lista da página: em uso da mais usada para a menos usada, vazias do cadastro no fim, em ordem alfabética. */
export function listarTagsDaPagina(
  lacos: ReadonlyArray<{ tags: ReadonlyArray<string> }>,
  cadastro: ReadonlyArray<TagCadastrada>
): ItemTagPagina[] {
  const vivas = tagsVivas(cadastro);
  const porChave = new Map(vivas.map((tag) => [tag.chave, tag]));
  const emUso = new Map<string, ItemTagPagina>();
  for (const laco of lacos) {
    for (const tag of laco.tags) {
      const chave = chaveTag(tag);
      if (!chave) continue;
      const atual = emUso.get(chave);
      if (atual) atual.total += 1;
      else emUso.set(chave, { chave, nome: tag, icone: porChave.get(chave)?.icone ?? null, total: 1 });
    }
  }
  const usadas = [...emUso.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
  const vazias = vivas
    .filter((tag) => !emUso.has(tag.chave))
    .map((tag) => ({ chave: tag.chave, nome: tag.nome, icone: tag.icone, total: 0 }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return [...usadas, ...vazias];
}

export type ErroNomeTag = 'vazio' | 'repetida';

export const MENSAGEM_ERRO_NOME_TAG: Record<ErroNomeTag, string> = {
  vazio: 'Escreva o nome da tag.',
  repetida: 'Essa tag já existe.',
};

/** Valida o nome de uma tag nova contra as tags que a página mostra. */
export function validarNovaTag(bruto: string, existentes: ReadonlyArray<string>): ErroNomeTag | null {
  const nome = normalizarTag(bruto);
  if (!nome) return 'vazio';
  if (temTag(existentes, nome)) return 'repetida';
  return null;
}

/** Ao renomear, o cadastro fica com o ícone do destino; sem ícone no destino, herda o da origem. */
export function iconeAoRenomear(origem: string | null | undefined, destino: string | null | undefined): string | null {
  return destino ?? origem ?? null;
}

/** Aplica o renome no cadastro: apaga a origem e grava o destino com o ícone da regra de fusão. */
export function planejarRenomeCadastro(
  cadastro: ReadonlyArray<TagCadastrada>,
  de: string,
  para: string,
  agora: string
): TagCadastrada[] {
  const nome = normalizarTag(para);
  const chaveDe = chaveTag(de);
  const chavePara = chaveTag(nome);
  if (!nome || !chaveDe) return [...cadastro];
  const origem = cadastro.find((tag) => tag.chave === chaveDe && !tag.deletedAt);
  const destino = cadastro.find((tag) => tag.chave === chavePara && !tag.deletedAt);
  const icone = iconeAoRenomear(origem?.icone, destino?.icone);
  const semAsDuas = cadastro.filter((tag) => tag.chave !== chaveDe && tag.chave !== chavePara);
  const apagadas: TagCadastrada[] =
    origem && chaveDe !== chavePara ? [{ ...origem, deletedAt: agora, updatedAt: agora }] : [];
  const anterior = cadastro.find((tag) => tag.chave === chavePara);
  const gravada: TagCadastrada = {
    chave: chavePara,
    nome,
    icone,
    createdAt: destino?.createdAt ?? origem?.createdAt ?? anterior?.createdAt ?? agora,
    updatedAt: agora,
    deletedAt: null,
  };
  return [...semAsDuas, ...apagadas, gravada];
}

/** Sugestões do campo de tag: primeiro as em uso, depois as vazias do cadastro. */
export function sugerirTagsComVazias(
  emUso: ReadonlyArray<string>,
  cadastro: ReadonlyArray<TagCadastrada>,
  termo: string,
  escolhidas: ReadonlyArray<string>,
  limite = 6
): string[] {
  const vazias = tagsVivas(cadastro)
    .map((tag) => tag.nome)
    .filter((nome) => !temTag(emUso, nome))
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const daUso = sugerirTags(emUso, termo, escolhidas, limite);
  const dasVazias = sugerirTags(vazias, termo, escolhidas, limite);
  return [...daUso, ...dasVazias].slice(0, limite);
}

/** Registro gravado ao criar a tag ou trocar o ícone; a tag viva mantém nome e criação. */
export function tagAoSalvar(
  anterior: TagCadastrada | undefined,
  nome: string,
  icone: string | null,
  agora: string
): TagCadastrada {
  const viva = anterior && !anterior.deletedAt ? anterior : undefined;
  return {
    chave: chaveTag(nome),
    nome: viva ? viva.nome : nome,
    icone,
    createdAt: viva ? viva.createdAt : agora,
    updatedAt: agora,
    deletedAt: null,
  };
}

/** Mais novo por updatedAt vence; empate fica com o que já está aplicado. */
export function tagMaisNova(candidata: Pick<TagCadastrada, 'updatedAt'>, atual?: Pick<TagCadastrada, 'updatedAt'> | null): boolean {
  if (!atual) return true;
  return Date.parse(candidata.updatedAt) > Date.parse(atual.updatedAt);
}
