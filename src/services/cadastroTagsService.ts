/**
 * Única porta do cadastro de tags (ícone e tags sem laço). No PC grava no SQLite (tabela
 * tags_cadastro); no navegador com a conta aberta, na coleção da conta (tagsContaService, carregado
 * sob demanda); no navegador sem conta, no localStorage.
 * Este módulo só entra por import dinâmico, para não pesar no boot.
 */
import {
  chaveTag,
  MENSAGEM_ERRO_NOME_TAG,
  planejarRenomeCadastro,
  tagAoSalvar,
  tagsVivas,
  type TagCadastrada,
} from '../contracts/cadastroTags';
import { normalizarIconeTag } from '../contracts/iconesTag';
import { normalizarTag } from '../contracts/tagBase';
import { emWeb } from './plataforma';
import { emAmbienteTauri } from './tauriBridge';

export const CHAVE_CADASTRO_TAGS = 'lembretes:tags:v1';

async function invocar<T>(comando: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(comando, args);
}

/** Mesma regra do pastasService: na web o cadastro mora na conta quando ela está aberta. */
async function contaAberta() {
  if (!emWeb() || emAmbienteTauri()) return null;
  const conta = await import('./tagsContaService');
  return conta.tagsContaAtiva() ? conta : null;
}

/** O que este navegador guardou sem conta, inclusive as apagadas; sobe para a conta ao entrar. */
export function lerCadastroLocal(): TagCadastrada[] {
  return lerLocal();
}

function lerLocal(): TagCadastrada[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_CADASTRO_TAGS) ?? '[]') as unknown;
    if (!Array.isArray(bruto)) return [];
    return bruto
      .filter((item): item is TagCadastrada => !!item && typeof item === 'object' && typeof item.nome === 'string')
      .map((item) => ({
        chave: chaveTag(item.nome),
        nome: normalizarTag(item.nome),
        icone: normalizarIconeTag(item.icone),
        createdAt: String(item.createdAt ?? ''),
        updatedAt: String(item.updatedAt ?? ''),
        deletedAt: item.deletedAt ? String(item.deletedAt) : null,
      }))
      .filter((item) => item.chave);
  } catch {
    return [];
  }
}

function gravarLocal(cadastro: TagCadastrada[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(CHAVE_CADASTRO_TAGS, JSON.stringify(cadastro));
}

/** Para os testes: começa do zero. */
export function resetarCadastroLocalParaTeste(): void {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(CHAVE_CADASTRO_TAGS);
}

export async function listarCadastroTags(): Promise<TagCadastrada[]> {
  if (emAmbienteTauri()) return invocar<TagCadastrada[]>('listar_tags_cadastro');
  const conta = await contaAberta();
  if (conta) return conta.listarTagsConta();
  return tagsVivas(lerLocal());
}

/** Cria a tag no cadastro ou troca o ícone dela. Nome vazio é recusado. */
export async function salvarTagCadastro(nomeBruto: string, iconeBruto: string | null): Promise<TagCadastrada> {
  const nome = normalizarTag(nomeBruto);
  if (!nome) throw new Error(MENSAGEM_ERRO_NOME_TAG.vazio);
  const icone = normalizarIconeTag(iconeBruto);
  if (emAmbienteTauri()) return invocar<TagCadastrada>('salvar_tag_cadastro', { chave: chaveTag(nome), nome, icone });
  const conta = await contaAberta();
  if (conta) return conta.salvarTagConta(nome, icone);
  const cadastro = lerLocal();
  const chave = chaveTag(nome);
  const gravada = tagAoSalvar(cadastro.find((tag) => tag.chave === chave), nome, icone, new Date().toISOString());
  gravarLocal([...cadastro.filter((tag) => tag.chave !== chave), gravada]);
  return gravada;
}

/** Renome no cadastro com a regra de fusão do ícone. Os laços são renomeados pelo useLacos. */
export async function renomearTagCadastro(de: string, para: string): Promise<void> {
  if (!normalizarTag(para)) throw new Error(MENSAGEM_ERRO_NOME_TAG.vazio);
  if (emAmbienteTauri()) return invocar<void>('renomear_tag_cadastro', {
      deChave: chaveTag(de),
      paraChave: chaveTag(para),
      paraNome: normalizarTag(para),
    });
  const conta = await contaAberta();
  if (conta) return conta.renomearTagConta(de, para);
  gravarLocal(planejarRenomeCadastro(lerLocal(), de, para, new Date().toISOString()));
}

/** Soft delete: a tag sai do cadastro, a linha fica com deletedAt. */
export async function apagarTagCadastro(nome: string): Promise<void> {
  if (emAmbienteTauri()) return invocar<void>('apagar_tag_cadastro', { chave: chaveTag(nome) });
  const conta = await contaAberta();
  if (conta) return conta.apagarTagConta(nome);
  const chave = chaveTag(nome);
  const agora = new Date().toISOString();
  gravarLocal(
    lerLocal().map((tag) => (tag.chave === chave && !tag.deletedAt ? { ...tag, deletedAt: agora, updatedAt: agora } : tag))
  );
}
