import { useState, type FormEvent } from 'react';
import { useCaptura } from '../../hooks/useCaptura';
import { Botao } from '../ui/Botao';
import { CampoTexto } from '../ui/CampoTexto';
import { SeletorTagsCaptura } from './SeletorTagsCaptura';

/** Tela que abre depois do compartilhar do Android: prévia, comentário, tags por toque e Salvar. */
export default function TelaCaptura() {
  const params = new URLSearchParams(window.location.search);
  const { estado, salvando, erro, salvar, tagsEmUso } = useCaptura(params.get('id'));
  const [comentario, setComentario] = useState('');
  const [tags, setTags] = useState<string[]>([]);

  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    void salvar(comentario, tags);
  };

  return (
    <main className="min-h-dvh bg-canvas px-4 py-6 text-ink">
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <h1 className="text-base font-semibold">Guardar no Lembretes</h1>

        {estado.fase === 'carregando' && <p className="text-xs text-ink-muted">Abrindo o que você compartilhou…</p>}

        {estado.fase === 'indisponivel' && (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-ink-muted leading-relaxed">
              {params.get('erro')
                ? 'Não foi possível guardar o que chegou. Compartilhe de novo.'
                : 'Esta captura não está mais neste celular. Ela pode já ter ido para a Entrada.'}
            </p>
            <Botao variante="suave" onClick={() => window.location.replace('/app/?aba=entrada')}>
              Abrir a Entrada
            </Botao>
          </div>
        )}

        {estado.fase === 'pronta' && (
          <form onSubmit={enviar} className="flex flex-col gap-4">
            <section aria-label="O que chegou" className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-panel p-3">
              {estado.registro.titulo && <p className="text-sm font-semibold">{estado.registro.titulo}</p>}
              {estado.registro.texto && (
                <p className="whitespace-pre-wrap break-words text-xs text-ink leading-relaxed">{estado.registro.texto}</p>
              )}
              {estado.registro.url && estado.registro.url !== estado.registro.texto && (
                <p className="break-all text-xs text-ink-muted">{estado.registro.url}</p>
              )}
              {estado.miniaturas.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {estado.miniaturas.map((url, indice) => (
                    <img
                      key={url}
                      src={url}
                      alt={`Imagem ${indice + 1} de ${estado.miniaturas.length}`}
                      className="aspect-square w-full rounded-lg object-cover"
                    />
                  ))}
                </div>
              )}
              {estado.miniaturas.length > 1 && (
                <p className="text-xs text-ink-muted">Cada imagem vira um laço, com o mesmo comentário.</p>
              )}
            </section>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="comentario-captura" className="text-xs font-medium">
                Comentário
              </label>
              <CampoTexto
                id="comentario-captura"
                value={comentario}
                onChange={(evento) => setComentario(evento.target.value)}
                placeholder="Ex.: comprar no sábado #mercado"
                aria-describedby={erro ? 'erro-captura' : undefined}
                autoFocus
              />
              {erro && (
                <p id="erro-captura" role="alert" className="text-xs text-danger">
                  {erro}
                </p>
              )}
            </div>

            <SeletorTagsCaptura emUso={tagsEmUso} escolhidas={tags} aoMudar={setTags} />

            <Botao type="submit" variante="primario" disabled={salvando} className="self-end">
              {salvando ? 'Salvando…' : 'Salvar'}
            </Botao>
          </form>
        )}
      </div>
    </main>
  );
}
