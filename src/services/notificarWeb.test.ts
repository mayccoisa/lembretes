import { afterEach, describe, expect, it, vi } from 'vitest';
import { tauriNotificarLembrete } from './tauriBridge';

const notificacaoOriginal = (globalThis as { Notification?: unknown }).Notification;
const swOriginal = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

afterEach(() => {
  (globalThis as { Notification?: unknown }).Notification = notificacaoOriginal;
  if (swOriginal) Object.defineProperty(navigator, 'serviceWorker', swOriginal);
  else delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

/** Chrome do Android: permissão concedida, mas o construtor lança "Illegal constructor". */
class NotificacaoAndroid {
  static permission = 'granted';
  static requestPermission = async () => 'granted';
  constructor() {
    throw new TypeError("Failed to construct 'Notification': Illegal constructor.");
  }
}

describe('tauriNotificarLembrete no navegador do celular', () => {
  it('usa o service worker quando o construtor de Notification é proibido', async () => {
    (globalThis as { Notification?: unknown }).Notification = NotificacaoAndroid;
    const showNotification = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: async () => ({ showNotification }) },
    });

    await expect(tauriNotificarLembrete('Laço', 'comprar pilhas')).resolves.toBeUndefined();
    expect(showNotification).toHaveBeenCalledWith('Laço', { body: 'comprar pilhas' });
  });

  it('nunca lança, mesmo sem service worker', async () => {
    (globalThis as { Notification?: unknown }).Notification = NotificacaoAndroid;
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: undefined });

    await expect(tauriNotificarLembrete('Laço', 'comprar pilhas')).resolves.toBeUndefined();
  });
});
