/**
 * Catálogo curado dos ícones de tag: ids estáveis em string, grupo e rótulo em português.
 * O mapa id → componente Lucide fica em src/components/tags/mapaIconesTag.ts, carregado sob demanda.
 */
import { semAcento } from './tagBase';

export interface IconeTag {
  id: string;
  rotulo: string;
  sinonimos: ReadonlyArray<string>;
}

export interface GrupoIconesTag {
  id: string;
  rotulo: string;
  icones: ReadonlyArray<IconeTag>;
}

const i = (id: string, rotulo: string, ...sinonimos: string[]): IconeTag => ({ id, rotulo, sinonimos });

export const GRUPOS_ICONES_TAG: ReadonlyArray<GrupoIconesTag> = [
  {
    id: 'casa',
    rotulo: 'Casa e rotina',
    icones: [
      i('casa', 'Casa', 'lar', 'moradia'),
      i('cama', 'Cama', 'dormir', 'sono', 'quarto'),
      i('sofa', 'Sofá', 'sala', 'descanso'),
      i('cozinha', 'Cozinha', 'comida', 'refeição', 'talheres'),
      i('cafe', 'Café', 'manhã', 'xícara'),
      i('lavar', 'Lavar roupa', 'máquina', 'limpeza'),
      i('planta', 'Planta', 'jardim', 'regar', 'folha'),
      i('chave', 'Chave', 'porta', 'segurança'),
    ],
  },
  {
    id: 'compras',
    rotulo: 'Compras e dinheiro',
    icones: [
      i('carrinho', 'Carrinho', 'mercado', 'compras', 'supermercado'),
      i('sacola', 'Sacola', 'loja', 'compras'),
      i('carteira', 'Carteira', 'dinheiro', 'gasto'),
      i('cartao', 'Cartão', 'crédito', 'pagamento', 'fatura'),
      i('recibo', 'Recibo', 'conta', 'boleto', 'nota'),
      i('cofrinho', 'Cofrinho', 'poupança', 'economia', 'guardar'),
      i('presente', 'Presente', 'aniversário', 'surpresa'),
      i('carro', 'Carro', 'veículo', 'oficina', 'combustível'),
    ],
  },
  {
    id: 'trabalho',
    rotulo: 'Trabalho e estudo',
    icones: [
      i('maleta', 'Maleta', 'trabalho', 'escritório', 'emprego'),
      i('notebook', 'Notebook', 'computador', 'código'),
      i('livro', 'Livro', 'leitura', 'ler', 'estudo'),
      i('formatura', 'Formatura', 'curso', 'faculdade', 'escola'),
      i('lapis', 'Lápis', 'escrever', 'anotar', 'tarefa'),
      i('calendario', 'Calendário', 'agenda', 'data', 'prazo'),
      i('email', 'E-mail', 'correio', 'mensagem', 'carta'),
      i('telefone', 'Telefone', 'ligar', 'ligação', 'celular'),
    ],
  },
  {
    id: 'saude',
    rotulo: 'Saúde',
    icones: [
      i('coracao', 'Coração', 'amor', 'saúde', 'cuidado'),
      i('remedio', 'Remédio', 'pílula', 'medicamento', 'farmácia'),
      i('medico', 'Médico', 'consulta', 'exame', 'clínica'),
      i('academia', 'Academia', 'treino', 'exercício', 'musculação'),
      i('fruta', 'Fruta', 'maçã', 'dieta', 'alimentação'),
      i('mente', 'Mente', 'cérebro', 'terapia', 'meditação'),
      i('bicicleta', 'Bicicleta', 'pedalar', 'passeio'),
    ],
  },
  {
    id: 'lazer',
    rotulo: 'Lazer e pessoas',
    icones: [
      i('musica', 'Música', 'som', 'canção', 'show'),
      i('filme', 'Filme', 'cinema', 'série'),
      i('jogo', 'Jogo', 'videogame', 'controle', 'game'),
      i('viagem', 'Viagem', 'avião', 'férias', 'voo'),
      i('pessoas', 'Pessoas', 'família', 'amigos', 'grupo'),
      i('bebe', 'Bebê', 'filho', 'criança'),
      i('cachorro', 'Cachorro', 'pet', 'animal', 'gato'),
      i('festa', 'Festa', 'comemoração', 'celebrar'),
      i('camera', 'Câmera', 'foto', 'fotografia'),
    ],
  },
];

export const ICONES_TAG: ReadonlyArray<IconeTag> = GRUPOS_ICONES_TAG.flatMap((grupo) => grupo.icones);

const IDS = new Set(ICONES_TAG.map((icone) => icone.id));

export function iconeTagValido(id: unknown): id is string {
  return typeof id === 'string' && IDS.has(id);
}

/** Aceita só id do catálogo; o resto vira "sem ícone". */
export function normalizarIconeTag(id: unknown): string | null {
  return iconeTagValido(id) ? id : null;
}

export function rotuloIconeTag(id: string | null | undefined): string | null {
  return ICONES_TAG.find((icone) => icone.id === id)?.rotulo ?? null;
}

function chaveBusca(valor: string): string {
  return semAcento(valor.trim().toLocaleLowerCase('pt-BR'));
}

/** Busca por rótulo e sinônimo, sem acento; devolve os grupos que sobraram, sem os vazios. */
export function buscarIconesTag(termo: string): GrupoIconesTag[] {
  const alvo = chaveBusca(termo);
  if (!alvo) return [...GRUPOS_ICONES_TAG];
  return GRUPOS_ICONES_TAG.map((grupo) => ({
    ...grupo,
    icones: grupo.icones.filter((icone) =>
      [icone.rotulo, ...icone.sinonimos].some((texto) => chaveBusca(texto).includes(alvo))
    ),
  })).filter((grupo) => grupo.icones.length > 0);
}
