/**
 * Service worker do /app: só recebe o compartilhar do Android.
 * Grava o que chegou na fila IndexedDB e abre a tela de captura. Sem cache de app e
 * sem Firebase: o envio para a conta acontece depois, na página, com a sessão aberta.
 */
import { gravarCaptura } from '../services/filaCapturaService';

interface EventoEspera extends Event {
  waitUntil(promessa: Promise<unknown>): void;
}
interface EventoFetch extends Event {
  request: Request;
  respondWith(resposta: Promise<Response>): void;
}
interface EscopoServiceWorker {
  location: Location;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(tipo: 'install' | 'activate', ouvinte: (evento: EventoEspera) => void): void;
  addEventListener(tipo: 'fetch', ouvinte: (evento: EventoFetch) => void): void;
}

const sw = self as unknown as EscopoServiceWorker;
const CAMINHO_COMPARTILHAR = '/app/compartilhar';

function campo(dados: FormData, nome: string): string | null {
  const valor = dados.get(nome);
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
}

async function receber(pedido: Request): Promise<Response> {
  const destino = new URL('/app/?janela=captura', sw.location.origin);
  try {
    const dados = await pedido.formData();
    const imagens = dados
      .getAll('imagens')
      .filter((item): item is File => item instanceof File && item.type.startsWith('image/'));
    const registro = await gravarCaptura({
      titulo: campo(dados, 'titulo'),
      texto: campo(dados, 'texto'),
      url: campo(dados, 'url'),
      imagens,
    });
    destino.searchParams.set('id', registro.id);
  } catch (erro) {
    console.warn('Não foi possível guardar o que chegou pelo compartilhar', erro);
    destino.searchParams.set('erro', '1');
  }
  return Response.redirect(destino.href, 303);
}

sw.addEventListener('install', (evento) => evento.waitUntil(sw.skipWaiting()));
sw.addEventListener('activate', (evento) => evento.waitUntil(sw.clients.claim()));
sw.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== 'POST' || url.pathname !== CAMINHO_COMPARTILHAR) return;
  evento.respondWith(receber(evento.request));
});
