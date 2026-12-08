-- Banco semente dos casos de contrato (mcp/contrato/casos). Datas sem fuso: valem na hora local
-- da máquina, como o app grava, para o resultado não depender do fuso de quem roda o teste.
-- O "agora" dos casos é 2026-12-07T10:00:00 (segunda-feira).
INSERT INTO pastas (id, nome, ordem, created_at, updated_at, deleted_at) VALUES
  ('p-trabalho', 'Trabalho', 'a0', '2026-11-01T09:00:00.000Z', '2026-11-01T09:00:00.000Z', NULL),
  ('p-zeta', 'zeta', NULL, '2026-11-02T09:00:00.000Z', '2026-11-02T09:00:00.000Z', NULL),
  ('p-casa', 'Casa', NULL, '2026-11-03T09:00:00.000Z', '2026-11-03T09:00:00.000Z', NULL),
  ('p-arvore', 'Árvore', NULL, '2026-11-04T09:00:00.000Z', '2026-11-04T09:00:00.000Z', NULL),
  ('p-velha', 'Velha', NULL, '2026-11-05T09:00:00.000Z', '2026-11-06T09:00:00.000Z', '2026-11-06T09:00:00.000Z');

INSERT INTO lacos (id, titulo, modo, texto, itens_json, cor_fita, imagem_url, imagem_nome, fixado,
  lembrar_em, notificado_em, recorrencia, intervalo_recorrencia, oculto_ate, chave_externa, canal_origem,
  estado, desfeito_em, created_at, updated_at, deleted_at, sync_version, ordem, tags_json, pasta_id) VALUES
  ('l-hoje-atrasado', 'Revisar proposta', 'checklist', '', '[{"id":"i1","texto":"Revisar contrato","concluido":false},{"id":"i2","texto":"Enviar","concluido":true}]', 'carmim', NULL, NULL, 1,
   '2026-12-07T08:00:00', NULL, NULL, 1, NULL, 'slack:#produto:proposta', 'Slack · #produto',
   'ativo', NULL, '2026-12-01T09:00:00.000Z', '2026-12-01T09:00:00.000Z', NULL, 3, 'a1', '["produto","mercado"]', 'p-trabalho'),
  ('l-hoje-tarde', 'Comprar pão', 'texto', 'Padaria da esquina', '[]', 'salvia', NULL, NULL, 0,
   '2026-12-07T18:30:00', NULL, NULL, 1, NULL, NULL, NULL,
   'ativo', NULL, '2026-12-02T09:00:00.000Z', '2026-12-02T09:00:00.000Z', NULL, 1, NULL, '["casa"]', 'p-casa'),
  ('l-ontem', 'Marcar consulta', 'texto', '', '[]', 'pessego', NULL, NULL, 0,
   '2026-12-06T09:00:00', '2026-12-06T09:00:05.000Z', NULL, 1, '2026-12-06T00:00:00', NULL, 'WhatsApp',
   'ativo', NULL, '2026-12-03T09:00:00.000Z', '2026-12-03T09:00:00.000Z', NULL, 2, NULL, '["saúde"]', NULL),
  ('l-amanha', 'Responder WAI-402', 'texto', 'Pendência do Jira', '[]', 'ambar', NULL, NULL, 0,
   '2026-12-08T09:00:00', NULL, NULL, 1, NULL, 'jira:WAI-402', 'Jira · WAI',
   'ativo', NULL, '2026-12-04T09:00:00.000Z', '2026-12-04T09:00:00.000Z', NULL, 1, NULL, '[]', 'p-velha'),
  ('l-agendado', 'Daily', 'texto', '', '[]', 'ceu', NULL, NULL, 0,
   '2026-12-08T09:00:00', NULL, 'diaria', 1, '2026-12-08T00:00:00', NULL, NULL,
   'ativo', NULL, '2026-12-05T09:00:00.000Z', '2026-12-05T09:00:00.000Z', NULL, 4, NULL, '["produto"]', 'p-trabalho'),
  ('l-desfeito', 'Pagar boleto', 'texto', '', '[]', 'carmim', NULL, NULL, 0,
   '2026-12-07T09:00:00', NULL, NULL, 1, NULL, NULL, NULL,
   'desfeito', '2026-12-07T09:30:00.000Z', '2026-12-05T10:00:00.000Z', '2026-12-05T10:00:00.000Z', NULL, 2, NULL, '["casa"]', 'p-casa'),
  ('l-excluido', 'Apagado', 'texto', '', '[]', 'ambar', NULL, NULL, 0,
   '2026-12-07T09:00:00', NULL, NULL, 1, NULL, NULL, NULL,
   'ativo', NULL, '2026-12-05T11:00:00.000Z', '2026-12-05T11:00:00.000Z', '2026-12-06T11:00:00.000Z', 2, NULL, '[]', NULL),
  ('l-sem-data', 'Ideias', 'texto', 'nota de mercado', '[]', 'lavanda', NULL, NULL, 0,
   NULL, NULL, NULL, 1, NULL, NULL, NULL,
   'ativo', NULL, '2026-12-05T12:00:00.000Z', '2026-12-05T12:00:00.000Z', NULL, 1, NULL, '[]', 'p-arvore'),
  ('l-entrada', 'Captura rápida', 'texto', '', '[]', 'ambar', NULL, NULL, 0,
   NULL, NULL, NULL, 1, NULL, NULL, NULL,
   'entrada', NULL, '2026-12-05T13:00:00.000Z', '2026-12-05T13:00:00.000Z', NULL, 1, NULL, '[]', NULL);
