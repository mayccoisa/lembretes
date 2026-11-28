const CHAVE = 'lembretes:boas-vindas-conta:v1';

export function lerBoasVindasConcluidas(): boolean {
  try {
    return globalThis.localStorage?.getItem(CHAVE) === 'concluidas';
  } catch {
    return false;
  }
}

export function guardarBoasVindasConcluidas(): void {
  try {
    globalThis.localStorage?.setItem(CHAVE, 'concluidas');
  } catch (erro) {
    console.warn('Não foi possível guardar a preferência de entrada da conta', erro);
  }
}
