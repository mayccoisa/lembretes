//! Contrato do MCP (Fatia 3a): o mesmo `mcp/contrato/ferramentas.json` e os mesmos casos de
//! `mcp/contrato/casos/*.json` que o `mcp/contrato.test.ts` roda contra o Node, aqui contra o Rust.
//! Cada arquivo de casos abre um banco semente novo e roda os casos em sequência (escrita da
//! fatia 3b muda o banco para o caso seguinte, igual ao Node).
use super::{ferramentas, lacos, protocolo};
use crate::db::migrar;
use rusqlite::Connection;
use serde_json::{json, Value};
use std::path::PathBuf;

fn pasta_contrato() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("mcp").join("contrato")
}

/// Mesmo algoritmo de `normalizarVolateis` em `mcp/contrato/apoio.ts`: troca o valor de cada chave
/// volátil por "<volatil>" direto no texto, sem reordenar as chaves.
pub fn normalizar_volateis(texto: &str, chaves: &[String]) -> String {
    let mut saida = texto.to_string();
    for chave in chaves {
        let marca = format!("\"{chave}\":");
        let bytes = saida.as_bytes();
        let mut resultado = String::new();
        let mut inicio = 0;
        while let Some(rel) = saida[inicio..].find(&marca) {
            let valor_inicio = inicio + rel + marca.len();
            let mut fim = valor_inicio;
            if bytes.get(fim) == Some(&b'"') {
                fim += 1;
                while fim < bytes.len() && bytes[fim] != b'"' {
                    fim += if bytes[fim] == b'\\' { 2 } else { 1 };
                }
                fim += 1;
            } else {
                while fim < bytes.len() && !b",}]".contains(&bytes[fim]) {
                    fim += 1;
                }
            }
            resultado.push_str(&saida[inicio..valor_inicio]);
            resultado.push_str("\"<volatil>\"");
            inicio = fim;
        }
        resultado.push_str(&saida[inicio..]);
        saida = resultado;
    }
    saida
}

fn banco_semente(semente: &str) -> Connection {
    let conn = Connection::open_in_memory().expect("banco em memoria");
    migrar(&conn).expect("migrar");
    let sql = std::fs::read_to_string(pasta_contrato().join(semente)).expect("semente");
    conn.execute_batch(&sql).expect("aplicar semente");
    conn
}

#[test]
fn tools_list_igual_ao_contrato_do_node() {
    let conn = Connection::open_in_memory().unwrap();
    migrar(&conn).unwrap();
    let r = protocolo::despachar(&conn, &json!({"jsonrpc":"2.0","id":1,"method":"tools/list"})).unwrap();
    let arquivo: Value = serde_json::from_str(&std::fs::read_to_string(pasta_contrato().join("ferramentas.json")).unwrap()).unwrap();
    assert_eq!(r["result"]["tools"], arquivo);
    let nomes: Vec<&str> = r["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
    assert_eq!(
        nomes,
        [
            "entender_lembretes",
            "resumo_vencimentos_hoje",
            "listar_lacos",
            "criar_ou_atualizar_laco",
            "atualizar_laco",
            "desfazer_laco",
            "reamarrar_laco",
            "excluir_laco",
            "listar_tags",
            "listar_pastas",
            "criar_pasta",
            "renomear_pasta",
            "apagar_pasta",
            "mover_laco_para_pasta"
        ]
    );
}

#[test]
fn casos_de_contrato_iguais_ao_node() {
    let mut arquivos: Vec<PathBuf> = std::fs::read_dir(pasta_contrato().join("casos"))
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .collect();
    arquivos.sort();
    assert!(!arquivos.is_empty());
    let mut falhas = Vec::new();
    let mut total = 0;
    for arquivo in arquivos {
        let conteudo: Value = serde_json::from_str(&std::fs::read_to_string(&arquivo).unwrap()).unwrap();
        let conn = banco_semente(conteudo["semente"].as_str().unwrap());
        let agora = lacos::ler_data(conteudo["agora"].as_str().unwrap()).expect("agora do caso");
        for caso in conteudo["casos"].as_array().unwrap() {
            total += 1;
            let nome = caso["nome"].as_str().unwrap();
            let params = json!({ "name": caso["ferramenta"], "arguments": caso["entrada"] });
            let r = protocolo::chamar_em(&conn, json!(1), &params, agora);
            let resultado = &r["result"];
            let erro = resultado["isError"] == true;
            let texto = resultado["content"][0]["text"].as_str().unwrap_or("").to_string();
            let esperado = &caso["esperado"];
            if erro != (esperado["isError"] == true) {
                falhas.push(format!("{nome}: isError {erro}, esperado {}. Texto: {texto}", esperado["isError"]));
                continue;
            }
            if !erro {
                let do_texto: Value = serde_json::from_str(&texto).unwrap();
                assert_eq!(resultado["structuredContent"], do_texto, "{nome}: structuredContent difere do texto");
            }
            if caso["comparar"].as_str().unwrap_or("texto") == "texto" {
                let volateis: Vec<String> = caso["volateis"]
                    .as_array()
                    .map(|l| l.iter().filter_map(|v| v.as_str().map(String::from)).collect())
                    .unwrap_or_default();
                let obtido = normalizar_volateis(&texto, &volateis);
                let alvo = normalizar_volateis(esperado["texto"].as_str().unwrap(), &volateis);
                if obtido != alvo {
                    falhas.push(format!("{nome}:\n  obtido   {obtido}\n  esperado {alvo}"));
                }
            }
        }
    }
    assert!(falhas.is_empty(), "{} de {total} casos divergem do Node:\n{}", falhas.len(), falhas.join("\n"));
}

#[test]
fn as_14_ferramentas_respondem_pelo_rust() {
    let conn = banco_semente("semente.sql");
    let entradas = [
        ("entender_lembretes", json!({})),
        ("resumo_vencimentos_hoje", json!({})),
        ("listar_lacos", json!({})),
        ("criar_ou_atualizar_laco", json!({ "titulo": "Novo" })),
        ("atualizar_laco", json!({ "id": "l-sem-data", "titulo": "Ideias novas" })),
        ("desfazer_laco", json!({ "id": "l-hoje-tarde" })),
        ("reamarrar_laco", json!({ "id": "l-hoje-tarde" })),
        ("excluir_laco", json!({ "id": "l-ontem" })),
        ("listar_tags", json!({})),
        ("listar_pastas", json!({})),
        ("criar_pasta", json!({ "nome": "Nova" })),
        ("renomear_pasta", json!({ "pasta": "Nova", "novoNome": "Outra" })),
        ("mover_laco_para_pasta", json!({ "id": "l-sem-data", "pasta": "Outra" })),
        ("apagar_pasta", json!({ "pasta": "Outra" })),
    ];
    assert_eq!(entradas.len(), ferramentas::lista_publicada().len());
    for (nome, args) in entradas {
        assert!(ferramentas::ferramenta(nome).is_some(), "{nome} fora do contrato");
        let r = protocolo::chamar_em(&conn, json!(1), &json!({ "name": nome, "arguments": args }), chrono::Utc::now());
        let texto = r["result"]["content"][0]["text"].as_str().unwrap_or("");
        assert_ne!(r["result"]["isError"], true, "{nome} respondeu erro: {texto}");
        assert!(!texto.contains("ainda nao esta disponivel"), "{nome}: {texto}");
    }
}

#[test]
fn normalizar_volateis_mantem_a_ordem() {
    let texto = r#"{"id":"abc","n":1,"createdAt":"2026-01-01T00:00:00.000Z","syncVersion":7,"x":{"id":"d\"e"}}"#;
    let chaves: Vec<String> = ["id", "createdAt", "syncVersion"].iter().map(|s| s.to_string()).collect();
    assert_eq!(
        normalizar_volateis(texto, &chaves),
        r#"{"id":"<volatil>","n":1,"createdAt":"<volatil>","syncVersion":"<volatil>","x":{"id":"<volatil>"}}"#
    );
}

#[test]
fn chave_de_pasta_ignora_acento_e_caixa_como_o_node() {
    assert_eq!(lacos::chave_nome_pasta("  Árvore   Ação "), "arvore acao");
    assert!(lacos::mesma_tag("#Saúde", "SAUDE"));
}
