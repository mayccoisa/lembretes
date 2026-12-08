//! Fatia 5: `lembretes.exe --mcp-ponte`, o MCP `stdio` que o Claude Desktop abre.
//! Roda o mesmo núcleo do HTTP dentro do próprio processo (plano, item c): funciona com o app
//! fechado e não depende da porta. Cada pedido confere o token de `LEMBRETES_TOKEN` no banco;
//! ausente, desconhecido ou revogado responde o erro e encerra. Depois de uma escrita avisa o
//! app aberto (`RECARREGAR` na porta de instância única) para o mural atualizar.
use super::{protocolo, tokens};
use chrono::Utc;
use rusqlite::Connection;
use serde_json::{json, Value};
use std::io::{BufRead, Write};

pub const MENSAGEM_TOKEN_INVALIDO: &str = "Token revogado ou desconhecido. Gere outro em Conectar IA, no Lembretes.";
pub const MENSAGEM_SEM_TOKEN: &str = "Falta o LEMBRETES_TOKEN. Conecte de novo pelo Conectar IA, no Lembretes.";
const TOKEN_INVALIDO: i64 = -32001;

fn erro(id: Value, mensagem: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": TOKEN_INVALIDO, "message": mensagem } })
}

/// Laço da ponte, com entrada, saída e aviso injetáveis (os testes usam memória).
/// Devolve o código de saída do processo: 0 quando a entrada acaba, 1 quando o token cai.
pub fn rodar(conn: &Connection, token: Option<&str>, entrada: impl BufRead, mut saida: impl Write, avisar: impl Fn()) -> i32 {
    for linha in entrada.lines() {
        let Ok(linha) = linha else { return 0 };
        if linha.trim().is_empty() {
            continue;
        }
        let mensagem = match serde_json::from_str::<Value>(&linha) {
            Ok(m) => m,
            Err(_) => {
                let _ = writeln!(saida, "{}", protocolo::erro_de_parse());
                let _ = saida.flush();
                continue;
            }
        };
        let id = mensagem.get("id").cloned();
        let token_id = match token.filter(|t| !t.trim().is_empty()) {
            None => Err(MENSAGEM_SEM_TOKEN),
            Some(valor) => match tokens::id_do_token_ativo(conn, valor.trim()) {
                Ok(Some(id)) => Ok(id),
                _ => Err(MENSAGEM_TOKEN_INVALIDO),
            },
        };
        let token_id = match token_id {
            Ok(t) => t,
            Err(texto) => {
                if let Some(id) = id {
                    let _ = writeln!(saida, "{}", erro(id, texto));
                    let _ = saida.flush();
                }
                return 1;
            }
        };
        let _ = tokens::marcar_uso(conn, &token_id, Utc::now());
        let marco = protocolo::marco_de_escrita(conn, &mensagem);
        let resposta = protocolo::despachar(conn, &mensagem);
        if protocolo::mudou_o_mural(conn, marco) {
            avisar();
        }
        if let Some(r) = resposta {
            let _ = writeln!(saida, "{r}");
            let _ = saida.flush();
        }
    }
    0
}

#[cfg(test)]
mod testes {
    use super::*;

    fn banco() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrar(&conn).unwrap();
        conn
    }

    fn rodar_texto(conn: &Connection, token: Option<&str>, entrada: &str) -> (i32, Vec<Value>) {
        let mut saida = Vec::new();
        let codigo = rodar(conn, token, entrada.as_bytes(), &mut saida, || {});
        let linhas = String::from_utf8(saida).unwrap().lines().map(|l| serde_json::from_str(l).unwrap()).collect();
        (codigo, linhas)
    }

    const INICIO: &str = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{\"protocolVersion\":\"2025-06-18\"}}\n{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}\n{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\"}\n";

    #[test]
    fn token_ativo_lista_as_ferramentas() {
        let conn = banco();
        let t = tokens::criar_token(&conn, "Claude Desktop").unwrap();
        let (codigo, r) = rodar_texto(&conn, Some(&t.token), INICIO);
        assert_eq!(codigo, 0);
        assert_eq!(r.len(), 2);
        assert_eq!(r[0]["result"]["serverInfo"]["name"], "lembretes");
        assert_eq!(r[1]["result"]["tools"].as_array().unwrap().len(), super::super::ferramentas::lista_publicada().len());
        assert!(r[1]["result"]["tools"].as_array().unwrap().len() >= 13);
    }

    #[test]
    fn token_revogado_responde_erro_e_encerra() {
        let conn = banco();
        let t = tokens::criar_token(&conn, "Claude Desktop").unwrap();
        tokens::revogar_token(&conn, &t.id).unwrap();
        let (codigo, r) = rodar_texto(&conn, Some(&t.token), INICIO);
        assert_eq!(codigo, 1);
        assert_eq!(r.len(), 1);
        assert_eq!(r[0]["error"]["message"], MENSAGEM_TOKEN_INVALIDO);
        assert!(!r[0].to_string().contains(&t.token));
    }

    #[test]
    fn sem_token_responde_erro() {
        let conn = banco();
        let (codigo, r) = rodar_texto(&conn, None, INICIO);
        assert_eq!(codigo, 1);
        assert_eq!(r[0]["error"]["message"], MENSAGEM_SEM_TOKEN);
    }
}
