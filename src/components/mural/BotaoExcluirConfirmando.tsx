import { useEffect, useState, type CSSProperties } from 'react';
import { Trash2 } from 'lucide-react';
import { Botao } from '../ui/Botao';

/** Tempo em que o segundo toque ainda confirma; depois o botão volta a ser só a lixeira. */
const JANELA_CONFIRMAR_MS = 4000;

interface BotaoExcluirConfirmandoProps {
  aoExcluir: () => void | Promise<void>;
  /** Com rótulo ("Excluir") no modal; só o ícone no cartão. */
  comRotulo?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Excluir laço ativo com confirmação curta: o primeiro toque arma (no modal, "Excluir?";
 * no cartão estreito, a lixeira ganha o fundo de perigo), o segundo exclui. Sem diálogo, porque a exclusão não tem desfazer (o aviso de desfazer só reamarra).
 */
export function BotaoExcluirConfirmando({ aoExcluir, comRotulo = false, className = '', style }: BotaoExcluirConfirmandoProps) {
  const [armado, setArmado] = useState(false);

  useEffect(() => {
    if (!armado) return;
    const timer = setTimeout(() => setArmado(false), JANELA_CONFIRMAR_MS);
    return () => clearTimeout(timer);
  }, [armado]);

  if (armado) {
    return (
      <Botao
        variante="perigo"
        apenasIcone={!comRotulo}
        aria-label="Confirmar exclusão do laço"
        title="Toque de novo para excluir"
        onClick={(ev) => {
          ev.stopPropagation();
          setArmado(false);
          void aoExcluir();
        }}
        onBlur={() => setArmado(false)}
        autoFocus
        className={className.replace(/\S*opacity-0\S*/g, '')}
      >
        <Trash2 className="h-3.5 w-3.5" />
        {comRotulo && <span>Excluir?</span>}
      </Botao>
    );
  }

  return (
    <Botao
      variante={comRotulo ? 'suave' : 'fantasma'}
      apenasIcone={!comRotulo}
      aria-label="Excluir laço"
      title="Excluir laço"
      onClick={(ev) => {
        ev.stopPropagation();
        setArmado(true);
      }}
      style={style}
      className={className}
    >
      <Trash2 className="h-3.5 w-3.5" />
      {comRotulo && <span>Excluir</span>}
    </Botao>
  );
}
