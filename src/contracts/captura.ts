import type { NovoLacoInput } from './laco';
import { extrairHashtags, normalizarListaTags } from './tags';

/** Canal gravado em todo laço que chega pelo compartilhar do Android. */
export const CANAL_CAPTURA_ANDROID = 'android-compartilhar';

const TAMANHO_TITULO = 60;

export interface DadosCaptura {
  titulo: string | null;
  texto: string | null;
  url: string | null;
  imagensCount: number;
  comentario: string | null;
  /** Tags escolhidas por toque na tela de captura; registros antigos não trazem. */
  tags?: ReadonlyArray<string> | null;
}

function limpar(valor: string | null | undefined): string {
  return (valor ?? '').trim();
}

function tituloDoComentario(comentario: string): string {
  const primeiraLinha = comentario.split('\n')[0]?.trim() ?? '';
  if (primeiraLinha.length <= TAMANHO_TITULO) return primeiraLinha;
  return `${primeiraLinha.slice(0, TAMANHO_TITULO - 1).trimEnd()}…`;
}

/**
 * Monta os laços de uma captura: um por imagem (todos com o mesmo comentário) ou um só.
 * As tags escolhidas vêm primeiro; as hashtags do comentário se somam a elas sem repetir,
 * até o máximo de 5, e saem do texto. A URL entra uma vez só.
 * A imagem não vai aqui: quem escoa a fila põe o anexo de cada laço na ordem devolvida.
 */
export function montarCapturas(dados: DadosCaptura): NovoLacoInput[] {
  const { texto: comentario, tags: hashtags } = extrairHashtags(limpar(dados.comentario));
  const tags = normalizarListaTags([...(dados.tags ?? []), ...hashtags]);
  const compartilhado = limpar(dados.texto);
  const url = limpar(dados.url);
  const partes = [comentario, compartilhado].filter(Boolean);
  if (url && !partes.some((parte) => parte.includes(url))) partes.push(url);
  const texto = partes.join('\n\n');
  const titulo = limpar(dados.titulo) || (comentario ? tituloDoComentario(comentario) : '');

  const base: NovoLacoInput = {
    titulo,
    texto,
    modo: 'texto',
    tags,
    estado: 'entrada',
    canalOrigem: CANAL_CAPTURA_ANDROID,
  };
  const quantidade = Math.max(1, dados.imagensCount);
  return Array.from({ length: quantidade }, () => ({ ...base, tags: [...tags] }));
}
