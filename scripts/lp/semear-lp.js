(() => {
  const agora = new Date();
  const iso = (d) => d.toISOString();
  const hojeAs = (h, m) => { const d = new Date(agora); d.setHours(h, m, 0, 0); return iso(d); };
  const emDias = (n, h) => { const d = new Date(agora); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return iso(d); };
  const img = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300"><rect width="480" height="300" fill="#e9eef5"/>' +
    '<rect x="24" y="24" width="432" height="36" rx="8" fill="#ffffff"/><rect x="40" y="36" width="140" height="12" rx="6" fill="#c7d2e0"/>' +
    '<rect x="24" y="76" width="200" height="200" rx="12" fill="#ffffff"/><rect x="240" y="76" width="216" height="94" rx="12" fill="#ffffff"/>' +
    '<rect x="240" y="182" width="216" height="94" rx="12" fill="#ffffff"/><circle cx="124" cy="160" r="48" fill="#f4b8c1"/>' +
    '<rect x="256" y="96" width="150" height="12" rx="6" fill="#c7d2e0"/><rect x="256" y="118" width="110" height="10" rx="5" fill="#dde4ee"/>' +
    '<rect x="256" y="202" width="170" height="12" rx="6" fill="#c7d2e0"/><rect x="256" y="224" width="90" height="10" rx="5" fill="#dde4ee"/></svg>');
  let n = 0;
  const base = (o) => ({
    id: 'lp-' + (++n), titulo: '', modo: 'texto', texto: '', itens: [], corFita: 'carmim', imagemUrl: null, imagemNome: null,
    fixado: false, ordem: 'a' + String(n).padStart(2, '0'), tags: [], lembrarEm: null, notificadoEm: null, recorrencia: null,
    intervaloRecorrencia: 1, ocultoAte: null, chaveExterna: null, canalOrigem: null, pastaId: null, estado: 'ativo',
    desfeitoEm: null, createdAt: iso(agora), updatedAt: iso(agora), deletedAt: null, ...o,
  });
  const it = (texto, concluido) => ({ id: 'i' + Math.random().toString(36).slice(2, 8), texto, concluido });
  const lacos = [
    base({ titulo: 'Pagar o condomínio', texto: 'Boleto chega no e-mail. Conferir a taxa extra.', corFita: 'ambar', fixado: true, lembrarEm: hojeAs(18, 0), pastaId: 'casa', tags: ['contas'] }),
    base({ titulo: 'Mercado da semana', modo: 'checklist', corFita: 'salvia', fixado: true, pastaId: 'casa',
      itens: [it('Leite e ovos', true), it('Café em grão', true), it('Pão de fermentação natural', false), it('Frutas da estação', false), it('Detergente', false)] }),
    base({ titulo: 'Ideia para a home', texto: 'Cards maiores no topo e o resumo do dia ao lado.', corFita: 'ceu', imagemUrl: img, imagemNome: 'rascunho-home.png', pastaId: 'trabalho', tags: ['ideias'] }),
    base({ titulo: 'Ligar para a Dra. Paula', texto: 'Remarcar o retorno para a próxima semana.', corFita: 'lavanda', lembrarEm: emDias(1, 14), tags: ['saude'] }),
    base({ titulo: 'Revisar a proposta', modo: 'checklist', corFita: 'carmim', lembrarEm: hojeAs(16, 30), pastaId: 'trabalho', tags: ['trabalho'],
      itens: [it('Ajustar o cronograma', true), it('Conferir os valores', false), it('Enviar até as 17h', false)] }),
    base({ titulo: 'Presente da Ana', texto: 'Livro de receitas ou aquela caneca azul da feira.', corFita: 'pessego', tags: ['pessoal'] }),
    base({ titulo: 'Trocar o filtro do ar', texto: 'A cada três meses.', corFita: 'salvia', recorrencia: 'mensal', intervaloRecorrencia: 3, lembrarEm: emDias(4, 9), pastaId: 'casa' }),
    base({ titulo: 'Senha do Wi-Fi da visita', texto: 'Está no verso do roteador, na sala.', corFita: 'ambar', pastaId: 'casa' }),
    base({ titulo: 'Regar as plantas', texto: 'Feito ontem.', corFita: 'salvia', estado: 'desfeito', desfeitoEm: iso(agora) }),
  ];
  const pastas = [
    { id: 'casa', nome: 'Casa', createdAt: iso(agora), updatedAt: iso(agora), deletedAt: null },
    { id: 'trabalho', nome: 'Trabalho', createdAt: iso(agora), updatedAt: iso(agora), deletedAt: null },
  ];
  localStorage.setItem('lembretes:lacos:v1', JSON.stringify(lacos));
  localStorage.setItem('lembretes:pastas:v1', JSON.stringify(pastas));
  return lacos.length + ' laços';
})()
