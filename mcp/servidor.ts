import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { criarRepositorioSqlite } from './banco';
import { GUIA_AGENTE, registrarFerramentas } from './ferramentas';

export function criarServidorMcp() {
  const server = new McpServer(
    { name: 'lembretes', version: '0.6.0' },
    { instructions: GUIA_AGENTE }
  );
  registrarFerramentas(server, criarRepositorioSqlite());
  return server;
}

export function iniciarServidorMcp() {
  const handle = serveStdio(criarServidorMcp);
  for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sinal, () => {
      void handle.close();
    });
  }
}
