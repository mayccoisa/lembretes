//! Conectar IA: núcleo do MCP local dentro do próprio app.
//! Fatia 1: tokens. Fatia 2: servidor HTTP em 127.0.0.1 e despachante JSON-RPC. Fatia 3a: tools/list
//! vindo de mcp/contrato/ferramentas.json, ferramentas de leitura e casos de contrato comuns ao Node.
//! A ponte stdio e as escritas entram nas fatias seguintes do plano em docs/plano-conectar-ia.md.
pub mod clientes;
pub mod entrada;
pub mod escritas;
pub mod ferramentas;
pub mod lacos;
pub mod pastas_escrita;
pub mod ponte;
pub mod http;
pub mod protocolo;
pub mod tokens;

#[cfg(test)]
mod testes_http;

#[cfg(test)]
mod testes_contrato;
