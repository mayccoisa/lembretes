/**
 * Aplica a interpretação da fala (interpretarVoz) aos campos de um laço em edição e
 * desfaz um achado por vez (Fatia 5, decisões A-9 e A-10). Função pura: o compositor e
 * o modal guardam o estado; aqui só se calcula o próximo.
 *
 * Só tipos vêm do interpretarVoz, para que ele continue carregando sob demanda.
 */
import type { AchadoFala, InterpretacaoFala } from './interpretarVoz';
import type { ItemChecklist, ModoConteudo } from './laco';
import { MAXIMO_TAGS, mesmaTag } from './tags';

export interface CamposFala {
  modo: ModoConteudo;
  texto: string;
  itens: ItemChecklist[];
  /** ISO ou null. */
  lembrarEm: string | null;
  tags: string[];
}

/** O que cada achado mudou, para o desfazer reverter só aquilo. */
export type AchadoAplicado =
  | { id: string; tipo: 'data'; trecho: string; lembrarEm: string }
  | { id: string; tipo: 'tag'; trecho: string; tag: string; jaExistia: boolean }
  | {
      id: string;
      tipo: 'lista';
      trecho: string;
      quantidade: number;
      /** Ids dos itens acrescentados no checklist. */
      idsItens: string[];
      /** Bloco de linhas acrescentado ao texto (laço em modo texto com conteúdo). */
      linhas: string | null;
      trocouModo: boolean;
    };

export interface ResultadoFala {
  campos: CamposFala;
  aplicados: AchadoAplicado[];
}

type NovoId = () => string;

function preenchidos(itens: ItemChecklist[]): ItemChecklist[] {
  return itens.filter((i) => i.texto.trim());
}

function anexarAoTexto(texto: string, trecho: string): string {
  if (!trecho) return texto;
  return texto.trim() ? `${texto}\n${trecho}` : trecho;
}

/** Devolve um trecho ao laço: fim do texto, ou item novo quando o laço é checklist. */
function devolverTrecho(campos: CamposFala, trecho: string, novoId: NovoId): CamposFala {
  if (!trecho.trim()) return campos;
  if (campos.modo === 'checklist') {
    return { ...campos, itens: [...preenchidos(campos.itens), { id: novoId(), texto: trecho, concluido: false }] };
  }
  return { ...campos, texto: anexarAoTexto(campos.texto, trecho) };
}

/**
 * Junta o texto transcrito e o que foi entendido nele aos campos atuais.
 * Data só entra se o laço ainda não tem data; tags somam até 5; lista troca o laço vazio
 * para checklist ou acrescenta itens (checklist) ou linhas (texto). Achado que não pôde
 * ser aplicado devolve o trecho ao texto, para nada da fala se perder.
 */
export function aplicarFala(atual: CamposFala, interpretacao: InterpretacaoFala, novoId: NovoId): ResultadoFala {
  const aplicados: AchadoAplicado[] = [];
  let campos: CamposFala = { ...atual, itens: [...atual.itens], tags: [...atual.tags] };
  const sobras: string[] = [];
  const limpo = interpretacao.texto.trim();
  const vazio = !campos.texto.trim() && preenchidos(campos.itens).length === 0 && !limpo;

  for (const achado of interpretacao.achados) {
    const id = novoId();
    if (achado.tipo === 'data') {
      if (campos.lembrarEm) {
        sobras.push(achado.trecho);
        continue;
      }
      campos.lembrarEm = achado.lembrarEm;
      aplicados.push({ id, tipo: 'data', trecho: achado.trecho, lembrarEm: achado.lembrarEm });
    } else if (achado.tipo === 'tag') {
      const jaExistia = campos.tags.some((t) => mesmaTag(t, achado.tag));
      if (!jaExistia && campos.tags.length >= MAXIMO_TAGS) {
        sobras.push(achado.trecho);
        continue;
      }
      if (!jaExistia) campos.tags = [...campos.tags, achado.tag];
      aplicados.push({ id, tipo: 'tag', trecho: achado.trecho, tag: achado.tag, jaExistia });
    } else {
      const novos = achado.itens.map((texto) => ({ id: novoId(), texto, concluido: false }));
      if (vazio || campos.modo === 'checklist') {
        const trocouModo = campos.modo !== 'checklist';
        campos = { ...campos, modo: 'checklist', itens: [...preenchidos(campos.itens), ...novos] };
        aplicados.push({
          id, tipo: 'lista', trecho: achado.trecho, quantidade: novos.length,
          idsItens: novos.map((n) => n.id), linhas: null, trocouModo,
        });
      } else {
        const linhas = achado.itens.join('\n');
        campos = { ...campos, texto: anexarAoTexto(campos.texto, linhas) };
        aplicados.push({
          id, tipo: 'lista', trecho: achado.trecho, quantidade: novos.length,
          idsItens: [], linhas, trocouModo: false,
        });
      }
    }
  }

  const corpo = [limpo, ...sobras].filter(Boolean).join(' ');
  campos = devolverTrecho(campos, corpo, novoId);
  return { campos, aplicados };
}

/** Reverte um achado: tira o campo que ele preencheu e devolve o trecho falado ao laço. */
export function desfazerAchado(atual: CamposFala, achado: AchadoAplicado, novoId: NovoId): CamposFala {
  let campos: CamposFala = { ...atual };
  if (achado.tipo === 'data') {
    if (campos.lembrarEm === achado.lembrarEm) campos.lembrarEm = null;
  } else if (achado.tipo === 'tag') {
    if (!achado.jaExistia) campos.tags = campos.tags.filter((t) => !mesmaTag(t, achado.tag));
  } else if (achado.linhas !== null) {
    const pos = campos.texto.lastIndexOf(achado.linhas);
    if (pos >= 0) {
      campos.texto = (campos.texto.slice(0, pos) + campos.texto.slice(pos + achado.linhas.length)).replace(/\n+$/, '');
    }
  } else {
    const restantes = campos.itens.filter((i) => !achado.idsItens.includes(i.id));
    if (achado.trocouModo && preenchidos(restantes).length === 0) {
      campos = { ...campos, modo: 'texto', itens: [{ id: novoId(), texto: '', concluido: false }] };
    } else {
      campos.itens = restantes;
    }
  }
  return devolverTrecho(campos, achado.trecho, novoId);
}

/** Texto do chip "Entendi:" de cada achado. */
export function rotuloAchado(achado: AchadoAplicado): string {
  if (achado.tipo === 'tag') return `#${achado.tag}`;
  if (achado.tipo === 'lista') return achado.quantidade === 1 ? 'lista com 1 item' : `lista com ${achado.quantidade} itens`;
  const d = new Date(achado.lembrarEm);
  return d.toLocaleString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export type { AchadoFala };

