//! Despachante JSON-RPC 2.0 do MCP, sem rede: recebe a mensagem já lida e devolve a resposta.
//! Só o que o plano pede: initialize, notifications/initialized, ping, tools/list e tools/call.
//! Sem sessão, sem lote, sem servidor iniciando conversa.
use super::ferramentas::{self, ErroFerramenta};
use chrono::{DateTime, Utc};
use rusqlite::Connection;
use serde_json::{json, Value};

pub const VERSAO_PADRAO: &str = "2025-06-18";
const VERSOES_ACEITAS: [&str; 2] = ["2025-06-18", "2025-03-26"];

const PARSE_ERROR: i64 = -32700;
const INVALID_REQUEST: i64 = -32600;
const METHOD_NOT_FOUND: i64 = -32601;
const INVALID_PARAMS: i64 = -32602;

fn erro(id: Value, codigo: i64, mensagem: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": codigo, "message": mensagem } })
}

fn sucesso(id: Value, resultado: Value) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "result": resultado })
}

/// Corpo que não é JSON vira o erro padrão do JSON-RPC.
pub fn erro_de_parse() -> Value {
    erro(Value::Null, PARSE_ERROR, "Parse error")
}

/// Devolve `None` para notificação (o HTTP responde 202 sem corpo).
pub fn despachar(conn: &Connection, mensagem: &Value) -> Option<Value> {
    let Some(objeto) = mensagem.as_object() else {
        return Some(erro(Value::Null, INVALID_REQUEST, "Invalid Request: envie um objeto JSON-RPC (lote nao e aceito)."));
    };
    let metodo = objeto.get("method").and_then(Value::as_str);
    let id = objeto.get("id").cloned();
    if objeto.get("jsonrpc").and_then(Value::as_str) != Some("2.0") {
        return Some(erro(id.unwrap_or(Value::Null), INVALID_REQUEST, "Invalid Request"));
    }
    let Some(id) = id else {
        // Notificação (notifications/initialized e qualquer outra): nada a responder.
        return None;
    };
    let Some(metodo) = metodo else {
        // Resposta do cliente a pedido nosso: este servidor nunca pede nada, então só ignora.
        return None;
    };
    let params = objeto.get("params").cloned().unwrap_or(Value::Null);

    #[cfg(test)]
    if metodo == "teste/panico" {
        panic!("panico injetado pelo teste");
    }

    Some(match metodo {
        "initialize" => sucesso(id, inicializar(&params)),
        "ping" => sucesso(id, json!({})),
        "tools/list" => {
            let ferramentas = ferramentas::lista_publicada();
            sucesso(id, json!({ "tools": ferramentas }))
        }
        "tools/call" => chamar(conn, id, &params),
        _ => erro(id, METHOD_NOT_FOUND, &format!("Method not found: {metodo}")),
    })
}

fn inicializar(params: &Value) -> Value {
    let pedida = params.get("protocolVersion").and_then(Value::as_str);
    let versao = pedida.filter(|v| VERSOES_ACEITAS.contains(v)).unwrap_or(VERSAO_PADRAO);
    json!({
        "protocolVersion": versao,
        "capabilities": { "tools": { "listChanged": false } },
        "serverInfo": { "name": "lembretes", "version": env!("CARGO_PKG_VERSION") },
        "instructions": ferramentas::guia_agente()
    })
}

fn resultado_de_erro(mensagem: &str) -> Value {
    json!({
        "isError": true,
        "content": [{ "type": "text", "text": json!({ "erro": mensagem }).to_string() }]
    })
}

fn chamar(conn: &Connection, id: Value, params: &Value) -> Value {
    chamar_em(conn, id, params, Utc::now())
}

/// Total de linhas que a conexão já mudou (`total_changes()` do SQLite; transação desfeita não
/// devolve a conta).
fn linhas_mudadas(conn: &Connection) -> i64 {
    conn.query_row("SELECT total_changes()", [], |r| r.get(0)).unwrap_or(0)
}

/// Marco tirado antes de um `tools/call` de escrita, para depois saber se o mural mudou. `None`
/// quando a chamada não muda o que a janela mostra: leitura, ou reamarrar de laço já ativo e
/// visível (o Node regrava `updated_at`, mas a tela é a mesma).
pub fn marco_de_escrita(conn: &Connection, mensagem: &Value) -> Option<i64> {
    if mensagem.get("method").and_then(Value::as_str) != Some("tools/call") {
        return None;
    }
    let nome = mensagem["params"]["name"].as_str().filter(|n| ferramentas::e_escrita(n))?;
    if nome == "reamarrar_laco" {
        let id = mensagem["params"]["arguments"]["id"].as_str().unwrap_or_default();
        let ja_ativo: bool = conn
            .query_row(
                "SELECT estado = 'ativo' AND oculto_ate IS NULL FROM lacos WHERE id = ?1 AND deleted_at IS NULL",
                [id],
                |r| r.get(0),
            )
            .unwrap_or(false);
        if ja_ativo {
            return None;
        }
    }
    Some(linhas_mudadas(conn))
}

/// Depois da chamada: avisa as janelas (`lacos:mudou`) só se alguma linha foi gravada. Cobre o
/// `mudou: false` (nada gravado) e o erro depois de uma gravação parcial (a conta já andou).
pub fn mudou_o_mural(conn: &Connection, marco: Option<i64>) -> bool {
    marco.is_some_and(|antes| linhas_mudadas(conn) > antes)
}

/// `tools/call` com o relógio injetável (os casos de contrato fixam o "agora").
pub fn chamar_em(conn: &Connection, id: Value, params: &Value, agora: DateTime<Utc>) -> Value {
    let Some(nome) = params.get("name").and_then(Value::as_str) else {
        return erro(id, INVALID_PARAMS, "Invalid params: informe name.");
    };
    match ferramentas::executar(conn, nome, params.get("arguments"), agora) {
        Some(Ok((dados, texto))) => {
            let estruturado = json!({ "dados": dados });
            sucesso(id, json!({ "structuredContent": estruturado, "content": [{ "type": "text", "text": texto }] }))
        }
        Some(Err(ErroFerramenta::Execucao(mensagem))) => sucesso(id, resultado_de_erro(&mensagem)),
        Some(Err(ErroFerramenta::Validacao(texto))) => {
            sucesso(id, json!({ "isError": true, "content": [{ "type": "text", "text": texto }] }))
        }
        None => erro(id, INVALID_PARAMS, &format!("Tool {nome} not found")),
    }
}
