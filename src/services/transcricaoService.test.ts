import { beforeEach, describe, expect, it, vi } from 'vitest';
import { recusaDoAudio, extensaoDoAudio } from '../contracts/transcricao';

const fs = vi.hoisted(() => ({
  setDoc: vi.fn(),
  getDoc: vi.fn(),
  deleteDoc: vi.fn(),
  onSnapshot: vi.fn(),
  uploadBytes: vi.fn(),
  deleteObject: vi.fn(),
}));

vi.mock('./sincronizacaoService', () => ({ recursos: () => ({ banco: { nome: 'banco' }, storage: { nome: 'storage' } }) }));
vi.mock('firebase/firestore', () => ({
  collection: (_b: unknown, nome: string) => ({ nome }),
  doc: (...partes: unknown[]) => (partes.length === 1 ? { id: 'id-novo' } : { caminho: partes.slice(1).join('/') }),
  serverTimestamp: () => 'AGORA',
  setDoc: fs.setDoc,
  getDoc: fs.getDoc,
  deleteDoc: fs.deleteDoc,
  onSnapshot: fs.onSnapshot,
}));
vi.mock('firebase/storage', () => ({
  ref: (_s: unknown, caminho: string) => ({ caminho }),
  uploadBytes: fs.uploadBytes,
  deleteObject: fs.deleteObject,
}));

const servico = await import('./transcricaoService');

describe('transcricaoService', () => {
  beforeEach(() => {
    Object.values(fs).forEach((f) => f.mockReset());
    localStorage.clear();
  });

  it('lê plano e uso do mês corrente em UTC; sem documentos é gratuito com zero', async () => {
    const foto = (dados: Record<string, unknown> | null) => ({ exists: () => dados !== null, data: () => dados });
    fs.getDoc.mockImplementation(async (ref: { caminho: string }) =>
      ref.caminho === 'assinaturas/u1' ? foto({ plano: 'ilimitado' }) : foto({ meses: { '2026-12': 12, '2026-11': 3 } }),
    );
    expect(await servico.obterCotaVoz('u1', new Date('2026-12-07T12:00:00Z'))).toMatchObject({ plano: 'ilimitado', usadas: 12, limite: null });
    fs.getDoc.mockImplementation(async (ref: { caminho: string }) =>
      ref.caminho === 'assinaturas/u1' ? foto(null) : foto({ meses: { '2026-11': 3 } }),
    );
    expect(await servico.obterCotaVoz('u1', new Date('2026-12-07T12:00:00Z'))).toEqual({
      plano: 'gratuito', usadas: 0, limite: 10, restantes: 10, esgotada: false,
    });
    fs.getDoc.mockImplementation(async () => foto(null));
    expect(await servico.obterCotaVoz('u1', new Date('2026-11-30T23:00:00Z'))).toMatchObject({ usadas: 0, esgotada: false });
  });

  it('sobe o áudio e cria a entrada com exatamente os seis campos do contrato', async () => {
    fs.uploadBytes.mockResolvedValue({});
    fs.setDoc.mockResolvedValue(undefined);
    const id = await servico.enviarAudio('u1', new Blob(['x'], { type: 'audio/webm;codecs=opus' }), 9.04, 'webm');
    expect(id).toBe('id-novo');
    expect(fs.uploadBytes.mock.calls[0][0]).toEqual({ caminho: 'transcricoes/u1/id-novo.webm' });
    expect(fs.uploadBytes.mock.calls[0][2]).toEqual({ contentType: 'audio/webm;codecs=opus' });
    const [alvo, dados] = fs.setDoc.mock.calls[0];
    expect(alvo).toEqual({ caminho: 'transcricoes/id-novo' });
    expect(dados).toEqual({
      uid: 'u1', status: 'na_fila', caminhoAudio: 'transcricoes/u1/id-novo.webm',
      duracaoDeclarada: 9, criadoEm: 'AGORA', atualizadoEm: 'AGORA',
    });
  });

  it('apaga o áudio quando a criação da entrada falha', async () => {
    fs.uploadBytes.mockResolvedValue({});
    fs.setDoc.mockRejectedValue(new Error('regra'));
    fs.deleteObject.mockResolvedValue(undefined);
    await expect(servico.enviarAudio('u1', new Blob(['x']), 5, 'mp3')).rejects.toThrow('regra');
    expect(fs.deleteObject).toHaveBeenCalledWith({ caminho: 'transcricoes/u1/id-novo.mp3' });
  });

  it('escuta a entrada e traduz pronta, erro e entrada apagada', () => {
    const recebido: unknown[] = [];
    fs.onSnapshot.mockImplementation((_alvo, aoMudar) => {
      aoMudar({ exists: () => true, data: () => ({ status: 'pronta', texto: 'comprar pão' }) });
      aoMudar({ exists: () => true, data: () => ({ status: 'erro', erro: 'O áudio tem 130 s' }) });
      aoMudar({ exists: () => false, data: () => ({}) });
      return () => undefined;
    });
    servico.observarEntrada('u1', 'id-novo', (e) => recebido.push(e), () => undefined);
    expect(recebido).toEqual([
      { status: 'pronta', texto: 'comprar pão', erro: null },
      { status: 'erro', texto: null, erro: 'O áudio tem 130 s' },
      null,
    ]);
  });

  it('guarda a pendência por conta para sobreviver a recarregar', () => {
    servico.guardarPendencia('u1', 'id-novo');
    expect(servico.lerPendencia('u1')).toBe('id-novo');
    expect(servico.lerPendencia('u2')).toBeNull();
    servico.guardarPendencia('u1', null);
    expect(servico.lerPendencia('u1')).toBeNull();
  });
});

describe('recusa do arquivo antes de subir', () => {
  it('recusa acima de 3 MB, acima de 2 minutos e formato fora da lista', () => {
    expect(recusaDoAudio(4 * 1024 * 1024, 30, 'mp3')).toContain('limite é de 3 MB');
    expect(recusaDoAudio(1000, 125, 'webm')).toContain('limite é de 2 minutos');
    expect(recusaDoAudio(1000, 30, null)).toContain('Formato de áudio não aceito');
    expect(recusaDoAudio(1000, 120.5, 'webm')).toBeNull();
    expect(extensaoDoAudio('fala', 'audio/mpeg')).toBe('mp3');
    expect(extensaoDoAudio('fala.WAV', '')).toBe('wav');
  });
});
