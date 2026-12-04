import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Laco } from '../contracts/laco';
import type { ArmazemLacos } from './localStoreFallback';

const firebase = vi.hoisted(() => ({
  setDoc: vi.fn(),
  uploadBytes: vi.fn(),
  snapshot: null as null | ((s: unknown) => void),
  armazem: null as null | ArmazemLacos,
}));

vi.mock('firebase/firestore', () => ({
  collection: (..._partes: unknown[]) => 'colecao',
  doc: (_colecao: unknown, id: string) => id,
  setDoc: firebase.setDoc,
  onSnapshot: (_alvo: unknown, aoMudar: (s: unknown) => void) => {
    firebase.snapshot = aoMudar;
    return () => {};
  },
}));
vi.mock('firebase/storage', () => ({
  ref: (_storage: unknown, caminho: string) => caminho,
  uploadBytes: firebase.uploadBytes,
  deleteObject: vi.fn().mockResolvedValue(undefined),
  getBlob: vi.fn().mockResolvedValue(new Blob(['x'])),
}));
vi.mock('./sincronizacaoService', () => ({
  recursos: () => ({ banco: {}, storage: {} }),
  paraRemoto: (laco: Laco, imagem: unknown) => ({ ...laco, imagem }),
  remotoSchema: { safeParse: (dados: unknown) => ({ success: true, data: dados }) },
  deRemoto: ({ imagem: _imagem, revisao: _revisao, ...dados }: Record<string, unknown>) => dados,
  tiposImagem: { png: 'image/png' },
}));
vi.mock('./localStoreFallback', () => ({
  definirArmazemLacos: (armazem: ArmazemLacos) => {
    firebase.armazem = armazem;
  },
}));

import { lerEstadoFonteWeb, tentarSalvarDeNovo } from './estadoFonteWeb';
import { chavePendentesWeb, encerrarFonteWeb, iniciarFonteWeb } from './fonteWebService';

const IMAGEM = 'data:image/png;base64,iVBORw0KGgo=';
const original = { id: 'l1', titulo: 'Antes', fixado: false, imagemUrl: null, deletedAt: null } as unknown as Laco;

function emitir(...docs: Laco[]) {
  firebase.snapshot?.({
    docChanges: () => docs.map((dados) => ({ type: 'modified', doc: { id: dados.id, data: () => ({ ...dados, imagem: null }) } })),
  });
}

/** Espera a fila de escrita assentar: o resumo da imagem e o envio são assíncronos. */
const esperar = () => new Promise((ok) => setTimeout(ok, 30));
const lacoNaTela = () => firebase.armazem!.ler().find((laco) => laco.id === 'l1');

describe('fonte web: nada se perde em silêncio', () => {
  beforeEach(() => {
    encerrarFonteWeb();
    localStorage.clear();
    firebase.setDoc.mockReset().mockResolvedValue(undefined);
    firebase.uploadBytes.mockReset().mockRejectedValue(new Error('storage fora do ar'));
  });

  it('grava o texto e o fixar mesmo quando a imagem não sobe, e mostra a falha', async () => {
    void iniciarFonteWeb('u1');
    emitir(original);
    const editado = { ...original, titulo: 'Depois', fixado: true, imagemUrl: IMAGEM };
    firebase.armazem!.gravar([editado]);
    await esperar();

    expect(firebase.setDoc).toHaveBeenCalledWith('l1', expect.objectContaining({ titulo: 'Depois', fixado: true, imagem: null }));
    expect(lerEstadoFonteWeb().imagensComFalha.has('l1')).toBe(true);
    // O eco da conta não apaga a imagem colada que ainda não subiu.
    emitir({ ...original, titulo: 'Depois', fixado: true });
    expect(lacoNaTela()?.imagemUrl).toBe(IMAGEM);
  });

  it('guarda a alteração no navegador e a recupera ao recarregar', async () => {
    void iniciarFonteWeb('u1');
    emitir(original);
    firebase.armazem!.gravar([{ ...original, titulo: 'Depois', imagemUrl: IMAGEM }]);
    await esperar();
    expect(localStorage.getItem(chavePendentesWeb('u1'))).toContain('Depois');

    encerrarFonteWeb();
    void iniciarFonteWeb('u1');
    emitir(original);
    expect(lacoNaTela()?.titulo).toBe('Depois');
    expect(lacoNaTela()?.imagemUrl).toBe(IMAGEM);
    await esperar();
  });

  it('nova tentativa envia a imagem e limpa a pendência', async () => {
    void iniciarFonteWeb('u1');
    emitir(original);
    firebase.armazem!.gravar([{ ...original, imagemUrl: IMAGEM }]);
    await esperar();
    firebase.uploadBytes.mockResolvedValue(undefined);
    tentarSalvarDeNovo();
    await esperar();

    expect(firebase.uploadBytes).toHaveBeenCalledTimes(2);
    expect(firebase.uploadBytes).toHaveBeenLastCalledWith(expect.stringContaining('usuarios/u1/lembretes/l1/imagens/'), expect.anything(), { contentType: 'image/png' });
    expect(firebase.setDoc).toHaveBeenLastCalledWith('l1', expect.objectContaining({ imagem: expect.objectContaining({ extensao: 'png' }) }));
    expect(lerEstadoFonteWeb().imagensComFalha.size).toBe(0);
    expect(localStorage.getItem(chavePendentesWeb('u1'))).toBeNull();
  });

  it('falha do Firestore vira estado visível e fica pendente', async () => {
    firebase.setDoc.mockRejectedValue(new Error('sem permissão'));
    void iniciarFonteWeb('u1');
    emitir(original);
    firebase.armazem!.gravar([{ ...original, titulo: 'Depois' }]);
    await esperar();

    expect(lerEstadoFonteWeb()).toMatchObject({ gravacaoFalhou: true, pendentes: 1 });
    expect(localStorage.getItem(chavePendentesWeb('u1'))).toContain('Depois');
  });
});
