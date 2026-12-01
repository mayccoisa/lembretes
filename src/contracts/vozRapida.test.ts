import { describe, expect, it } from 'vitest';
import {
  acaoDoAtalhoVoz,
  apertoValido,
  atalhoDaTecla,
  MS_REPIQUE_ATALHO,
  proximoGesto,
  rotuloDoAtalho,
  type EfeitoGesto,
  type EstadoGesto,
  type EventoGesto,
} from './vozRapida';

function rodar(eventos: EventoGesto[]): { estado: EstadoGesto; efeitos: EfeitoGesto[] } {
  let estado: EstadoGesto = 'ocioso';
  const efeitos: EfeitoGesto[] = [];
  for (const evento of eventos) {
    const r = proximoGesto(estado, evento);
    estado = r.estado;
    if (r.efeito) efeitos.push(r.efeito);
  }
  return { estado, efeitos };
}

describe('acaoDoAtalhoVoz (A-5)', () => {
  it('alterna: parado grava, gravando para', () => {
    expect(acaoDoAtalhoVoz({ etapa: 'parado' }, true)).toBe('gravar');
    expect(acaoDoAtalhoVoz({ etapa: 'gravando', segundos: 3 }, true)).toBe('parar');
  });

  it('depois de pronto ou erro, o próximo aperto grava de novo', () => {
    expect(acaoDoAtalhoVoz({ etapa: 'pronto' }, true)).toBe('gravar');
    expect(acaoDoAtalhoVoz({ etapa: 'erro', mensagem: 'x', podeRepetir: false }, true)).toBe('gravar');
  });

  it('não abre outra gravação com áudio ainda a caminho do texto', () => {
    expect(acaoDoAtalhoVoz({ etapa: 'enviando' }, true)).toBe('ocupado');
    expect(acaoDoAtalhoVoz({ etapa: 'na_fila' }, true)).toBe('ocupado');
    expect(acaoDoAtalhoVoz({ etapa: 'transcrevendo' }, true)).toBe('ocupado');
  });

  it('sem conta liberada só avisa', () => {
    expect(acaoDoAtalhoVoz({ etapa: 'parado' }, false)).toBe('indisponivel');
    expect(acaoDoAtalhoVoz({ etapa: 'gravando', segundos: 1 }, false)).toBe('indisponivel');
  });
});

describe('apertoValido', () => {
  it('ignora o repique da tecla e aceita o segundo aperto de verdade', () => {
    expect(apertoValido(null, 1000)).toBe(true);
    expect(apertoValido(1000, 1000 + MS_REPIQUE_ATALHO - 1)).toBe(false);
    expect(apertoValido(1000, 1000 + MS_REPIQUE_ATALHO)).toBe(true);
  });
});

describe('proximoGesto (A-6 e RN-05)', () => {
  it('clique curto abre o mural', () => {
    expect(rodar([{ tipo: 'pressionar' }, { tipo: 'mover', distancia: 2 }, { tipo: 'soltar' }])).toEqual({
      estado: 'ocioso',
      efeitos: ['clique'],
    });
  });

  it('mexer mais de 4 px antes de 400 ms vira arraste, sem clique nem gravação', () => {
    const r = rodar([
      { tipo: 'pressionar' },
      { tipo: 'mover', distancia: 5 },
      { tipo: 'segurou' },
      { tipo: 'soltar' },
    ]);
    expect(r.efeitos).toEqual(['arrastar']);
    expect(r.estado).toBe('ocioso');
  });

  it('segurar 400 ms grava e soltar para, sem abrir o mural', () => {
    const r = rodar([{ tipo: 'pressionar' }, { tipo: 'segurou' }, { tipo: 'soltar' }]);
    expect(r.efeitos).toEqual(['iniciar_gravacao', 'parar_gravacao']);
  });

  it('mexer o ponteiro durante a gravação não vira arraste', () => {
    const r = rodar([{ tipo: 'pressionar' }, { tipo: 'segurou' }, { tipo: 'mover', distancia: 40 }]);
    expect(r).toEqual({ estado: 'segurando', efeitos: ['iniciar_gravacao'] });
  });

  it('ponteiro cancelado durante a gravação também para', () => {
    const r = rodar([{ tipo: 'pressionar' }, { tipo: 'segurou' }, { tipo: 'cancelar' }]);
    expect(r.efeitos).toEqual(['iniciar_gravacao', 'parar_gravacao']);
  });

  it('temporizador atrasado depois de soltar não grava', () => {
    const r = rodar([{ tipo: 'pressionar' }, { tipo: 'soltar' }, { tipo: 'segurou' }]);
    expect(r.efeitos).toEqual(['clique']);
  });
});

describe('atalhoDaTecla', () => {
  const base = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };

  it('monta a combinação no formato do plugin', () => {
    expect(atalhoDaTecla({ ...base, ctrlKey: true, altKey: true, code: 'KeyM' })).toBe('Control+Alt+M');
    expect(atalhoDaTecla({ ...base, ctrlKey: true, shiftKey: true, code: 'Digit5' })).toBe('Control+Shift+5');
    expect(atalhoDaTecla({ ...base, altKey: true, code: 'F9' })).toBe('Alt+F9');
  });

  it('recusa tecla sem modificador ou tecla que não é letra, número ou F', () => {
    expect(atalhoDaTecla({ ...base, code: 'KeyM' })).toBeNull();
    expect(atalhoDaTecla({ ...base, ctrlKey: true, code: 'Space' })).toBeNull();
  });

  it('rótulo curto para a tela', () => {
    expect(rotuloDoAtalho('Control+Alt+M')).toBe('Ctrl+Alt+M');
  });
});
