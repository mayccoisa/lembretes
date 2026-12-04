import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useCaptura } from '../../hooks/useCaptura';
import { Botao } from '../ui/Botao';
import { SeletorTagsCaptura } from './SeletorTagsCaptura';

/** Tela que abre depois do compartilhar do Android: prévia, comentário, tags por toque e Salvar. */
export default function TelaCaptura() {
  const params = new URLSearchParams(window.location.search);
  const { estado, salvando, erro, salvar, fechar, tagsEmUso } = useCaptura(params.get('id'));
  const [comentario, setComentario] = useState('');
  const [tags, setTags] = useState<string[]>([]);

  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    void salvar(comentario, tags);
  };

  return (
    <main className="flex min-h-dvh flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b border-border-subtle bg-panel px-1">
        <button
          type="button"
          onClick={() => void fechar()}
          aria-label="Fechar sem guardar"
          className="inline-flex h-12 w-12 items-center justify-center rounded-full text-ink-secondary hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand cursor-pointer"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-semibold">Guardar no Lembretes</h1>
      </header>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-4">

        {estado.fase === 'carregando' && <p className="text-sm text-ink-muted">Abrindo o que você compartilhou…</p>}

        {estado.fase === 'indisponivel' && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-ink-muted leading-relaxed">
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
          <form id="form-captura" onSubmit={enviar} className="flex flex-col gap-4 pb-32">
            <section aria-label="O que chegou" className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-panel p-3">
              {estado.registro.titulo && <p className="text-base font-semibold">{estado.registro.titulo}</p>}
              {estado.registro.texto && (
                <p className="whitespace-pre-wrap break-words text-sm text-ink leading-relaxed">{estado.registro.texto}</p>
              )}
              {estado.registro.url && estado.registro.url !== estado.registro.texto && (
                <p className="break-all text-sm text-ink-muted">{estado.registro.url}</p>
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
                <p className="text-sm text-ink-muted">Cada imagem vira um laço, com o mesmo comentário.</p>
              )}
            </section>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="comentario-captura" className="text-sm font-medium">
                Comentário
              </label>
              <textarea
                id="comentario-captura"
                value={comentario}
                onChange={(evento) => setComentario(evento.target.value)}
                placeholder="Ex.: comprar no sábado #mercado"
                aria-describedby={erro ? 'erro-captura' : undefined}
                rows={3}
                autoFocus
                className="min-h-24 w-full resize-none rounded-lg border border-border-subtle bg-panel px-3 py-3 text-base text-ink leading-relaxed placeholder:text-ink-muted focus:border-brand focus:outline-none"
              />
              {erro && (
                <p id="erro-captura" role="alert" className="text-sm text-danger">
                  {erro}
                </p>
              )}
            </div>

            <SeletorTagsCaptura emUso={tagsEmUso} escolhidas={tags} aoMudar={setTags} />

          </form>
        )}
      </div>

      {estado.fase === 'pronta' && (
        <footer className="sticky bottom-0 z-10 border-t border-border-subtle bg-panel px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-md flex-col gap-1.5">
            <Botao type="submit" form="form-captura" variante="primario" disabled={salvando} tamanho="amplo" className="w-full justify-center">
              {salvando ? 'Guardando…' : 'Guardar na Entrada'}
            </Botao>
            <p className="text-center text-sm text-ink-muted">Você organiza depois, no mural.</p>
          </div>
        </footer>
      )}
    </main>
  );
}
