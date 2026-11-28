export type FaseSincronizacao = 'iniciando' | 'desligada' | 'outra-conta' | 'sincronizando' | 'em-dia' | 'erro';
export type TomSincronizacao = 'neutro' | 'andamento' | 'atencao';

export interface ResumoSincronizacao {
  /** Texto curto para o cabeçalho do mural. */
  curto: string;
  /** Frase completa para o painel da conta. */
  detalhe: string;
  tom: TomSincronizacao;
}

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/** Tempo desde um instante em linguagem humana: "agora", "há 2 min", "há 3 h", "há 2 dias". */
export function tempoDesde(instante: number, agora: number): string {
  const passado = Math.max(0, agora - instante);
  if (passado < MINUTO) return 'agora';
  if (passado < HORA) return `há ${Math.floor(passado / MINUTO)} min`;
  if (passado < DIA) return `há ${Math.floor(passado / HORA)} h`;
  const dias = Math.floor(passado / DIA);
  return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
}

/**
 * Traduz a fase do motor de sincronização no que a pessoa lê no mural.
 * Sem conexão vence as fases de trabalho, porque é a causa que a pessoa consegue resolver.
 */
export function resumirSincronizacao(entrada: {
  fase: FaseSincronizacao;
  ultimaEmDia: number | null;
  online: boolean;
  agora: number;
}): ResumoSincronizacao {
  const { fase, ultimaEmDia, online, agora } = entrada;
  const vinculada = fase !== 'desligada' && fase !== 'outra-conta';
  if (!online && vinculada) {
    const quando = ultimaEmDia ? ` Última sincronização ${tempoDesde(ultimaEmDia, agora)}.` : '';
    return {
      curto: 'Sem conexão',
      detalhe: `Sem conexão, tudo salvo neste computador.${quando}`,
      tom: 'atencao',
    };
  }
  switch (fase) {
    case 'iniciando':
      return { curto: 'Verificando', detalhe: 'Conferindo a conexão deste computador.', tom: 'andamento' };
    case 'sincronizando':
      return { curto: 'Sincronizando', detalhe: 'Sincronizando lembretes e imagens.', tom: 'andamento' };
    case 'em-dia': {
      const quando = ultimaEmDia ? tempoDesde(ultimaEmDia, agora) : 'agora';
      return { curto: `Sincronizado ${quando}`, detalhe: `Sincronizado ${quando}. Lembretes e imagens em dia.`, tom: 'neutro' };
    }
    case 'erro':
      return {
        curto: 'Sincronização pendente',
        detalhe: 'A sincronização precisa de atenção. Tudo continua salvo neste computador.',
        tom: 'atencao',
      };
    case 'outra-conta':
      return { curto: 'Outra conta', detalhe: 'Este computador está vinculado a outra conta.', tom: 'atencao' };
    case 'desligada':
      return { curto: 'Sem sincronização', detalhe: 'A sincronização deste computador está desligada.', tom: 'neutro' };
  }
}
