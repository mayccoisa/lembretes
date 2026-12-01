import { ATALHO_MURAL } from '../contracts/vozRapida';
import { emAmbienteTauri } from './tauriBridge';

/**
 * Registra o atalho global de voz (A-5) e devolve quem o solta. Só o aperto conta: soltar a tecla
 * não faz nada, porque alternar é mais confiável que segurar no Windows.
 * Rejeita quando outro programa já reservou a combinação; quem chama mostra o aviso.
 * O plugin carrega sob demanda para não pesar no boot.
 */
export async function registrarAtalhoVoz(atalho: string, aoApertar: () => void): Promise<() => void> {
  if (!emAmbienteTauri()) return () => undefined;
  if (atalho === ATALHO_MURAL) throw new Error('O atalho do mural já usa essa combinação.');
  const plugin = await import('@tauri-apps/plugin-global-shortcut');
  // Recarregar a janela deixa o registro antigo preso sem handler: solta antes de registrar de novo.
  if (await plugin.isRegistered(atalho)) await plugin.unregister(atalho);
  await plugin.register(atalho, (evento) => {
    if (evento.state === 'Pressed') aoApertar();
  });
  return () => {
    void plugin.unregister(atalho).catch(() => undefined);
  };
}
