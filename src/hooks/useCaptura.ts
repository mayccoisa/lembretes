import { useEffect, useState } from 'react';
import { confirmarCaptura, descartarCaptura, lerCaptura, type RegistroCaptura } from '../services/capturaService';
import { lerTagsEmUso } from '../services/tagsEmUsoService';

/** Quantas tags em uso aparecem como chip na captura. */
const TAGS_VISIVEIS = 12;

export type EstadoCaptura =
  | { fase: 'carregando' }
  | { fase: 'indisponivel' }
  | { fase: 'pronta'; registro: RegistroCaptura; miniaturas: string[] };

/** Lê a captura que o service worker guardou e confirma com o comentário e as tags escolhidas. */
export function useCaptura(id: string | null) {
  const [estado, setEstado] = useState<EstadoCaptura>({ fase: 'carregando' });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tagsEmUso] = useState(() => lerTagsEmUso().slice(0, TAGS_VISIVEIS));

  useEffect(() => {
    if (!id) {
      setEstado({ fase: 'indisponivel' });
      return;
    }
    let vivo = true;
    let miniaturas: string[] = [];
    lerCaptura(id)
      .then((registro) => {
        if (!vivo) return;
        if (!registro) {
          setEstado({ fase: 'indisponivel' });
          return;
        }
        miniaturas = registro.imagens.map((imagem) => URL.createObjectURL(imagem));
        setEstado({ fase: 'pronta', registro, miniaturas });
      })
      .catch(() => vivo && setEstado({ fase: 'indisponivel' }));
    return () => {
      vivo = false;
      for (const url of miniaturas) URL.revokeObjectURL(url);
    };
  }, [id]);

  const salvar = async (comentario: string, tags: string[] = []) => {
    if (!id) return;
    setSalvando(true);
    setErro(null);
    try {
      await confirmarCaptura(id, comentario.trim(), tags);
      window.location.replace('/app/?aba=entrada');
    } catch {
      setErro('Não foi possível guardar no celular. Tente Salvar de novo.');
      setSalvando(false);
    }
  };

  /** Fecha sem guardar: descarta o registro não confirmado e volta para o mural. */
  const fechar = async () => {
    if (id) await descartarCaptura(id).catch(() => undefined);
    window.location.replace('/app/');
  };

  return { estado, salvando, erro, salvar, fechar, tagsEmUso };
}
