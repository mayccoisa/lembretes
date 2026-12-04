import { FolderInput } from 'lucide-react';
import type { Pasta } from '../../contracts/pastas';
import { Seletor } from '../ui/Seletor';

interface MoverParaPastaProps {
  pastas: ReadonlyArray<Pick<Pasta, 'id' | 'nome'>>;
  aoEscolher: (pastaId: string) => void;
}

/** Ação ao lado de "Mover para o mural" na Entrada: leva o laço ao mural já numa pasta. */
export default function MoverParaPasta({ pastas, aoEscolher }: MoverParaPastaProps) {
  return (
    <Seletor
      rotulo="Mover para o mural numa pasta"
      title="Mover para o mural já numa pasta"
      valor={null}
      variante="fantasma"
      alinhar="fim"
      conteudoGatilho={<FolderInput aria-hidden className="h-3.5 w-3.5" />}
      opcoes={pastas.map((pasta) => ({ valor: pasta.id, rotulo: pasta.nome }))}
      aoEscolher={aoEscolher}
    />
  );
}
