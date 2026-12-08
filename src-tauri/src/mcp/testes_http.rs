//! Testes de integração do servidor MCP HTTP: sobem o servidor de verdade numa porta livre e
//! conversam por TCP cru, para poder mandar Host e Origin arbitrários.
use super::ferramentas;
use super::http::{EstadoServidorMcp, GerenteMcp, Notificador};
use super::tokens;
use crate::db::{criar_pasta, migrar};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

struct Ambiente {
    db: Arc<Mutex<Connection>>,
    gerente: GerenteMcp,
    porta: u16,
    token: String,
    token_id: String,
}

fn porta_livre() -> u16 {
    TcpListener::bind("127.0.0.1:0").expect("porta livre").local_addr().expect("endereco").port()
}

fn ambiente() -> Ambiente {
    ambiente_com(Arc::new(|| {}))
}

fn ambiente_com(notificar: Notificador) -> Ambiente {
    let conn = Connection::open_in_memory().expect("banco em memoria");
    migrar(&conn).expect("migrar");
    let porta = porta_livre();
    tokens::gravar_porta(&conn, porta).expect("gravar porta");
    let criado = tokens::criar_token(&conn, "Teste").expect("criar token");
    let db = Arc::new(Mutex::new(conn));
    let gerente = GerenteMcp::novo(db.clone()).com_notificador(notificar);
    assert_eq!(
        gerente.sincronizar(),
        EstadoServidorMcp::Ligado { porta, endereco: format!("http://127.0.0.1:{porta}/mcp") }
    );
    Ambiente { db, gerente, porta, token: criado.token, token_id: criado.id }
}

/// Devolve (status, corpo).
fn pedir(porta: u16, metodo: &str, caminho: &str, cabecalhos: &[(&str, String)], corpo: &str) -> (u16, String) {
    let mut pedido = format!("{metodo} {caminho} HTTP/1.1\r\nConnection: close\r\nContent-Length: {}\r\n", corpo.len());
    for (nome, valor) in cabecalhos {
        pedido.push_str(&format!("{nome}: {valor}\r\n"));
    }
    pedido.push_str("\r\n");
    pedido.push_str(corpo);
    pedir_cru(porta, &pedido, Duration::from_secs(10))
}

fn pedir_cru(porta: u16, pedido: &str, prazo: Duration) -> (u16, String) {
    let mut conexao = TcpStream::connect(("127.0.0.1", porta)).expect("conectar");
    conexao.set_read_timeout(Some(prazo)).expect("timeout");
    // O servidor pode responder e fechar antes de ler tudo (413): erro de escrita aqui é esperado.
    let _ = conexao.write_all(pedido.as_bytes());
    let mut resposta = String::new();
    let _ = conexao.read_to_string(&mut resposta);
    let status = resposta.split(' ').nth(1).and_then(|s| s.parse().ok()).expect("status");
    let corpo = resposta.split_once("\r\n\r\n").map(|(_, c)| c.to_string()).unwrap_or_default();
    (status, corpo)
}

fn host(porta: u16) -> (&'static str, String) {
    ("Host", format!("127.0.0.1:{porta}"))
}

fn rpc(a: &Ambiente, token: &str, corpo: Value) -> (u16, String) {
    pedir(
        a.porta,
        "POST",
        "/mcp",
        &[host(a.porta), ("Authorization", format!("Bearer {token}")), ("Content-Type", "application/json".into())],
        &corpo.to_string(),
    )
}

fn rpc_ok(a: &Ambiente, corpo: Value) -> Value {
    let (status, texto) = rpc(a, &a.token, corpo);
    assert_eq!(status, 200, "corpo: {texto}");
    serde_json::from_str(&texto).expect("json")
}

#[test]
fn host_estranho_e_403_antes_do_token() {
    let a = ambiente();
    // "LOCALHOST:porta" com caixa diferente dar 403 é intencional: os clientes MCP mandam o Host
    // exatamente como está na URL configurada, e a regra fica estrita contra DNS rebinding.
    let maiusculo = format!("LOCALHOST:{}", a.porta);
    for h in ["site-do-atacante.com", "127.0.0.1:1", "localhost", maiusculo.as_str()] {
        let (status, _) = pedir(a.porta, "POST", "/mcp", &[("Host", h.into()), ("Authorization", format!("Bearer {}", a.token))], "{}");
        assert_eq!(status, 403, "host {h}");
    }
    let (status, _) = pedir(a.porta, "GET", "/saude", &[("Host", format!("localhost:{}", a.porta))], "");
    assert_eq!(status, 200);
}

#[test]
fn qualquer_origin_e_options_sao_403() {
    let a = ambiente();
    let (status, corpo) = pedir(
        a.porta,
        "POST",
        "/mcp",
        &[host(a.porta), ("Origin", "http://127.0.0.1".into()), ("Authorization", format!("Bearer {}", a.token)), ("Content-Type", "application/json".into())],
        r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#,
    );
    assert_eq!(status, 403);
    assert!(!corpo.contains(&a.token));
    let (status, _) = pedir(a.porta, "OPTIONS", "/mcp", &[host(a.porta)], "");
    assert_eq!(status, 403);
}

#[test]
fn sem_token_ou_token_errado_e_401_sem_ecoar_o_valor() {
    let a = ambiente();
    let (status, _) = pedir(a.porta, "POST", "/mcp", &[host(a.porta), ("Content-Type", "application/json".into())], r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#);
    assert_eq!(status, 401);
    let (status, corpo) = rpc(&a, "lmb_inventado", json!({"jsonrpc":"2.0","id":1,"method":"ping"}));
    assert_eq!(status, 401);
    assert!(!corpo.contains("lmb_inventado"));
}

#[test]
fn token_revogado_e_401_e_ultimo_revogado_desliga() {
    let a = ambiente();
    {
        let conn = a.db.lock().unwrap();
        let outro = tokens::criar_token(&conn, "Outro").unwrap();
        tokens::revogar_token(&conn, &a.token_id).unwrap();
        drop(outro);
    }
    assert!(matches!(a.gerente.sincronizar(), EstadoServidorMcp::Ligado { .. }));
    let (status, _) = rpc(&a, &a.token, json!({"jsonrpc":"2.0","id":1,"method":"ping"}));
    assert_eq!(status, 401);

    {
        let conn = a.db.lock().unwrap();
        for t in tokens::listar_tokens(&conn).unwrap() {
            tokens::revogar_token(&conn, &t.id).unwrap();
        }
    }
    assert_eq!(a.gerente.sincronizar(), EstadoServidorMcp::Desligado);
    assert!(TcpStream::connect(("127.0.0.1", a.porta)).is_err(), "porta ainda aberta depois de revogar o ultimo");
}

#[test]
fn get_e_delete_sao_405_com_token() {
    let a = ambiente();
    for metodo in ["GET", "DELETE"] {
        let (status, _) = pedir(a.porta, metodo, "/mcp", &[host(a.porta), ("Authorization", format!("Bearer {}", a.token))], "");
        assert_eq!(status, 405, "{metodo}");
    }
}

#[test]
fn content_type_errado_415_e_corpo_grande_413() {
    let a = ambiente();
    let (status, _) = pedir(a.porta, "POST", "/mcp", &[host(a.porta), ("Authorization", format!("Bearer {}", a.token)), ("Content-Type", "text/plain".into())], "{}");
    assert_eq!(status, 415);
    let grande = format!(
        "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nAuthorization: Bearer {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{{}}",
        a.porta,
        a.token,
        super::http::LIMITE_CORPO + 1
    );
    let (status, _) = pedir_cru(a.porta, &grande, Duration::from_secs(10));
    assert_eq!(status, 413);
}

#[test]
fn initialize_negocia_versao_e_traz_o_guia() {
    let a = ambiente();
    let r = rpc_ok(&a, json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}));
    assert_eq!(r["result"]["protocolVersion"], "2025-03-26");
    assert_eq!(r["result"]["serverInfo"]["name"], "lembretes");
    assert_eq!(r["result"]["instructions"], ferramentas::guia_agente());
    let r = rpc_ok(&a, json!({"jsonrpc":"2.0","id":2,"method":"initialize","params":{"protocolVersion":"2099-01-01"}}));
    assert_eq!(r["result"]["protocolVersion"], "2025-06-18");

    let (status, corpo) = rpc(&a, &a.token, json!({"jsonrpc":"2.0","method":"notifications/initialized"}));
    assert_eq!((status, corpo.as_str()), (202, ""));
    let r = rpc_ok(&a, json!({"jsonrpc":"2.0","id":3,"method":"ping"}));
    assert_eq!(r["result"], json!({}));
    let r = rpc_ok(&a, json!({"jsonrpc":"2.0","id":4,"method":"resources/list"}));
    assert_eq!(r["error"]["code"], -32601);
}

#[test]
fn tools_list_traz_as_14_ferramentas_do_contrato() {
    let a = ambiente();
    let r = rpc_ok(&a, json!({"jsonrpc":"2.0","id":1,"method":"tools/list"}));
    let tools = r["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), 14);
    let t = tools.iter().find(|t| t["name"] == "listar_pastas").unwrap();
    assert_eq!(t, ferramentas::ferramenta("listar_pastas").unwrap());
    assert_eq!(t["annotations"]["readOnlyHint"], true);
    assert_eq!(t["inputSchema"]["additionalProperties"], false);
}

#[test]
fn tools_call_listar_pastas_e_marca_uso() {
    let a = ambiente();
    {
        let conn = a.db.lock().unwrap();
        criar_pasta(&conn, "Casa").unwrap();
    }
    let r = rpc_ok(&a, json!({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"listar_pastas","arguments":{}}}));
    let dados = &r["result"]["structuredContent"]["dados"];
    assert_eq!(dados["total"], 1);
    assert_eq!(dados["pastas"][0]["nome"], "Casa");
    assert_eq!(dados["pastas"][0]["lacosAtivos"], 0);
    assert_eq!(dados["semPasta"]["lacosAtivos"], 0);
    let texto: Value = serde_json::from_str(r["result"]["content"][0]["text"].as_str().unwrap()).unwrap();
    assert_eq!(texto, r["result"]["structuredContent"]);
    assert!(r["result"]["content"][0]["text"].as_str().unwrap().starts_with(r#"{"dados":{"total":1,"pastas":[{"id":"#), "ordem das chaves diferente do Node");

    let conn = a.db.lock().unwrap();
    let uso = tokens::listar_tokens(&conn).unwrap()[0].ultimo_uso_em.clone();
    assert!(uso.is_some(), "marcar_uso nao gravou");
}

#[test]
fn tools_call_entender_lembretes_e_argumento_estranho() {
    let a = ambiente();
    let r = rpc_ok(&a, json!({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"entender_lembretes"}}));
    let dados = &r["result"]["structuredContent"]["dados"];
    assert_eq!(dados["guia"], ferramentas::guia_agente());
    assert_eq!(dados["coresDisponiveis"].as_array().unwrap().len(), 6);
    assert_eq!(dados["resumoHoje"]["totalAtivosVisiveis"], 0);

    let r = rpc_ok(&a, json!({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"listar_pastas","arguments":{"x":1}}}));
    assert_eq!(r["result"]["isError"], true);
    let r = rpc_ok(&a, json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"inexistente"}}));
    assert_eq!(r["error"]["code"], -32602);
}

#[test]
fn porta_ocupada_nao_liga_nem_pula_de_porta() {
    let ocupante = TcpListener::bind("127.0.0.1:0").unwrap();
    let porta = ocupante.local_addr().unwrap().port();
    let conn = Connection::open_in_memory().unwrap();
    migrar(&conn).unwrap();
    tokens::gravar_porta(&conn, porta).unwrap();
    tokens::criar_token(&conn, "Teste").unwrap();
    let gerente = GerenteMcp::novo(Arc::new(Mutex::new(conn)));
    assert_eq!(gerente.sincronizar(), EstadoServidorMcp::PortaOcupada { porta, outro_lembretes: false });
    assert_eq!(gerente.estado(), EstadoServidorMcp::PortaOcupada { porta, outro_lembretes: false });
}

#[test]
fn sem_token_ativo_o_servidor_nao_liga() {
    let conn = Connection::open_in_memory().unwrap();
    migrar(&conn).unwrap();
    let gerente = GerenteMcp::novo(Arc::new(Mutex::new(conn)));
    assert_eq!(gerente.sincronizar(), EstadoServidorMcp::Desligado);
}

/// Paridade com o servidor Node: os dois leem o guia e as descrições de mcp/contrato
/// (o tools/list completo é conferido em testes_contrato.rs).
#[test]
fn guia_e_descricoes_vem_do_contrato_nos_dois_servidores() {
    let node = include_str!("../../../mcp/servidor.ts");
    assert!(node.contains("readFileSync(new URL('guia-agente.md', PASTA_CONTRATO)"));
    for f in ferramentas::lista_publicada() {
        let nome = f["name"].as_str().unwrap();
        assert!(node.contains(&format!("descricaoDe('{nome}')")), "{nome} sem descricaoDe no servidor.ts");
    }
}

/// RN-19: a sincronização da conta nunca lê nem envia mcp_tokens nem mcp_config.
#[test]
fn rn19_sincronizacao_nunca_le_nem_envia_tokens() {
    let rust = include_str!("../db/sincronizacao.rs");
    let ts = include_str!("../../../src/services/sincronizacaoService.ts");
    for fonte in [rust, ts] {
        assert!(!fonte.contains("mcp_tokens") && !fonte.contains("mcp_config"));
    }

    let conn = Connection::open_in_memory().unwrap();
    migrar(&conn).unwrap();
    let token = tokens::criar_token(&conn, "Codex").unwrap();
    let novo: crate::db::NovoLacoInput = serde_json::from_value(json!({ "titulo": "Pagar conta" })).unwrap();
    crate::db::criar_laco(&conn, novo).unwrap();
    crate::db::criar_pasta(&conn, "Casa").unwrap();
    let pasta = std::env::temp_dir().join(format!("lembretes-rn19-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&pasta).unwrap();
    crate::db::vincular_conta_com_backup(&conn, "uid-teste", &pasta).unwrap();
    let _ = std::fs::remove_dir_all(&pasta);
    let lacos = crate::db::listar_para_sincronizar(&conn, "uid-teste").unwrap();
    let pastas = crate::db::listar_pastas_para_sincronizar(&conn, "uid-teste").unwrap();
    let enviado = format!("{}{}", serde_json::to_string(&lacos).unwrap(), serde_json::to_string(&pastas).unwrap());
    assert!(!enviado.contains(&token.token) && !enviado.contains("lmb_"));
}

/// Prova de ponta a ponta manual: sobe o servidor na porta padrão sobre um banco de teste e fica
/// de pé por LEMBRETES_E2E_SEGUNDOS. Os tokens vão para LEMBRETES_E2E_DIR/tokens.txt (nunca para
/// a saída); criar o arquivo LEMBRETES_E2E_DIR/revogar revoga o primeiro token.
/// Rodar: cargo test servidor_e2e_manual -- --ignored --nocapture
#[test]
#[ignore]
fn servidor_e2e_manual() {
    let dir = std::path::PathBuf::from(std::env::var("LEMBRETES_E2E_DIR").expect("LEMBRETES_E2E_DIR"));
    let segundos: u64 = std::env::var("LEMBRETES_E2E_SEGUNDOS").ok().and_then(|s| s.parse().ok()).unwrap_or(120);
    let conn = crate::db::abrir_banco(&dir.join("lembretes-teste.db")).expect("abrir banco de teste");
    let a = tokens::criar_token(&conn, &format!("E2E A {}", &uuid::Uuid::new_v4().to_string()[..8])).unwrap();
    let b = tokens::criar_token(&conn, &format!("E2E B {}", &uuid::Uuid::new_v4().to_string()[..8])).unwrap();
    if crate::db::listar_pastas(&conn).unwrap().is_empty() {
        criar_pasta(&conn, "Casa").unwrap();
    }
    std::fs::write(dir.join("tokens.txt"), format!("{}\n{}\n", a.token, b.token)).unwrap();
    let db = Arc::new(Mutex::new(conn));
    let gerente = GerenteMcp::novo(db.clone());
    println!("estado: {:?}", gerente.sincronizar());
    let fim = std::time::Instant::now() + Duration::from_secs(segundos);
    let mut revogado = false;
    while std::time::Instant::now() < fim {
        if !revogado && dir.join("revogar").exists() {
            tokens::revogar_token(&db.lock().unwrap(), &a.id).unwrap();
            println!("token A revogado; estado: {:?}", gerente.sincronizar());
            revogado = true;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
}

#[test]
fn authorization_sem_prefixo_bearer_e_401() {
    let a = ambiente();
    for valor in [a.token.clone(), format!("Basic {}", a.token), format!("bearer{}", a.token)] {
        let (status, _) = pedir(
            a.porta,
            "POST",
            "/mcp",
            &[host(a.porta), ("Authorization", valor), ("Content-Type", "application/json".into())],
            r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#,
        );
        assert_eq!(status, 401);
    }
}

#[test]
fn erro_do_banco_ao_conferir_token_e_503() {
    let a = ambiente();
    a.db.lock().unwrap().execute_batch("ALTER TABLE mcp_tokens RENAME TO mcp_tokens_fora").unwrap();
    let (status, _) = rpc(&a, &a.token, json!({"jsonrpc":"2.0","id":1,"method":"ping"}));
    assert_eq!(status, 503);
    a.db.lock().unwrap().execute_batch("ALTER TABLE mcp_tokens_fora RENAME TO mcp_tokens").unwrap();
}

#[test]
fn panico_no_despachante_nao_envenena_o_banco() {
    let a = ambiente();
    let (status, corpo) = rpc(&a, &a.token, json!({"jsonrpc":"2.0","id":9,"method":"teste/panico"}));
    assert_eq!(status, 500);
    assert!(corpo.contains("-32603"));
    assert!(!a.db.is_poisoned(), "lock do banco envenenado pelo panic");
    let r = rpc_ok(&a, json!({"jsonrpc":"2.0","id":10,"method":"ping"}));
    assert_eq!(r["result"], json!({}));
}

#[test]
fn revogar_o_ultimo_com_requisicao_em_voo_nao_trava() {
    let a = ambiente();
    // Cliente que manda o cabeçalho e para antes do corpo.
    let mut parado = TcpStream::connect(("127.0.0.1", a.porta)).unwrap();
    parado.set_read_timeout(Some(Duration::from_secs(15))).unwrap();
    let cabeca = format!(
        "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nAuthorization: Bearer {}\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{{",
        a.porta, a.token
    );
    parado.write_all(cabeca.as_bytes()).unwrap();
    std::thread::sleep(Duration::from_millis(200));

    tokens::revogar_token(&a.db.lock().unwrap(), &a.token_id).unwrap();
    let inicio = std::time::Instant::now();
    assert_eq!(a.gerente.sincronizar(), EstadoServidorMcp::Desligado);
    assert!(inicio.elapsed() < Duration::from_millis(1500), "desligar esperou a conexao parada: {:?}", inicio.elapsed());
    assert!(TcpListener::bind(("127.0.0.1", a.porta)).is_ok(), "porta nao foi liberada");

    // A conexão parada recebe 408 dentro do prazo de leitura, sem ficar pendurada para sempre.
    let mut resposta = String::new();
    let _ = parado.read_to_string(&mut resposta);
    assert!(resposta.starts_with("HTTP/1.1 408"), "resposta: {resposta}");
}

#[test]
fn definir_porta_religa_na_nova_e_libera_a_antiga() {
    let a = ambiente();
    let nova = porta_livre();
    tokens::gravar_porta(&a.db.lock().unwrap(), nova).unwrap();
    assert_eq!(
        a.gerente.sincronizar(),
        EstadoServidorMcp::Ligado { porta: nova, endereco: format!("http://127.0.0.1:{nova}/mcp") }
    );
    let (status, _) = pedir(nova, "GET", "/saude", &[host(nova)], "");
    assert_eq!(status, 200);
    assert!(TcpListener::bind(("127.0.0.1", a.porta)).is_ok(), "porta antiga continua presa");
    assert!(tokens::gravar_porta(&a.db.lock().unwrap(), 80).is_err());
}

/// Prova da migração 009 sobre uma CÓPIA do banco real (nunca o original).
/// Rodar: LEMBRETES_COPIA_DB=<copia.db> cargo test migracao_009_sobre_copia_real -- --ignored --nocapture
#[test]
#[ignore]
fn migracao_009_sobre_copia_real() {
    let caminho = std::path::PathBuf::from(std::env::var("LEMBRETES_COPIA_DB").expect("LEMBRETES_COPIA_DB"));
    let contar = |conn: &Connection| -> (i64, i64, i64, i64) {
        let n = |sql: &str| conn.query_row(sql, [], |row| row.get::<_, i64>(0)).unwrap();
        (
            n("PRAGMA user_version"),
            n("SELECT COUNT(id) FROM lacos"),
            n("SELECT COUNT(id) FROM pastas"),
            n("SELECT COUNT(id) FROM lacos WHERE deleted_at IS NULL"),
        )
    };
    let antes = contar(&Connection::open(&caminho).unwrap());
    let conn = crate::db::abrir_banco(&caminho).expect("migrar a copia");
    let depois = contar(&conn);
    let reaberto = contar(&crate::db::abrir_banco(&caminho).expect("reabrir a copia"));
    println!("antes (versao, lacos, pastas, lacos vivos): {antes:?}");
    println!("depois: {depois:?}");
    println!("reaberto: {reaberto:?}");
    assert_eq!(depois.0, crate::db::VERSAO_ATUAL_DO_BANCO);
    assert_eq!((antes.1, antes.2, antes.3), (depois.1, depois.2, depois.3));
    assert_eq!(depois, reaberto);
    assert!(!tokens::ha_token_ativo(&conn).unwrap());
}

#[test]
fn escrita_com_sucesso_avisa_as_janelas_e_leitura_nao() {
    // O aviso roda fora do lock do banco: o notificador só conta se conseguir pegar o banco.
    let avisos = Arc::new(AtomicUsize::new(0));
    let banco: Arc<Mutex<Option<Arc<Mutex<Connection>>>>> = Arc::new(Mutex::new(None));
    let (contador, alvo) = (avisos.clone(), banco.clone());
    let a = ambiente_com(Arc::new(move || {
        let db = alvo.lock().unwrap().clone().expect("banco do teste");
        assert!(db.try_lock().is_ok(), "notificador chamado com o banco travado");
        contador.fetch_add(1, Ordering::SeqCst);
    }));
    *banco.lock().unwrap() = Some(a.db.clone());
    let chamar = |nome: &str, args: Value| {
        rpc_ok(&a, json!({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":nome,"arguments":args}}))
    };

    let criado = chamar("criar_ou_atualizar_laco", json!({"titulo":"Ligar"}));
    assert_eq!(criado["result"]["structuredContent"]["dados"]["acao"], "criado");
    assert_eq!(avisos.load(Ordering::SeqCst), 1);

    let lista = chamar("listar_lacos", json!({}));
    assert_eq!(lista["result"]["structuredContent"]["dados"]["total"], 1);
    chamar("entender_lembretes", json!({}));
    assert_eq!(avisos.load(Ordering::SeqCst), 1, "leitura nao avisa");

    let falhou = chamar("desfazer_laco", json!({"id":"nao-existe"}));
    assert_eq!(falhou["result"]["isError"], true);
    assert_eq!(avisos.load(Ordering::SeqCst), 1, "escrita com erro nao avisa");

    let id = criado["result"]["structuredContent"]["dados"]["laco"]["id"].as_str().unwrap().to_string();
    chamar("desfazer_laco", json!({"id":id}));
    assert_eq!(avisos.load(Ordering::SeqCst), 2);

    chamar("reamarrar_laco", json!({"id":id}));
    assert_eq!(avisos.load(Ordering::SeqCst), 3, "reamarrar o desfeito avisa");
    let de_novo = chamar("reamarrar_laco", json!({"id":id}));
    assert_eq!(de_novo["result"]["isError"], Value::Null);
    assert_eq!(avisos.load(Ordering::SeqCst), 3, "reamarrar laco ja ativo nao avisa");

    let parado = chamar("mover_laco_para_pasta", json!({"id":id,"pasta":null}));
    assert_eq!(parado["result"]["structuredContent"]["dados"]["mudou"], false);
    assert_eq!(avisos.load(Ordering::SeqCst), 3, "mudou false nao avisa");

    let sem_pasta = chamar("criar_ou_atualizar_laco", json!({"titulo":"X","pasta":"Nao existe"}));
    assert_eq!(sem_pasta["result"]["isError"], true);
    assert_eq!(avisos.load(Ordering::SeqCst), 3, "erro antes de gravar nao avisa");
}

#[test]
fn erro_depois_de_gravar_desfaz_tudo_e_ainda_avisa() {
    // Laço com chaveExterna numa pasta; o gatilho falha o UPDATE do conteúdo depois que a pasta
    // já foi gravada. A transação desfaz a pasta, e o marco ainda vê a gravação e avisa.
    let conn = Connection::open_in_memory().unwrap();
    migrar(&conn).unwrap();
    let casa = criar_pasta(&conn, "Casa").unwrap();
    let agora = chrono::Utc::now();
    let chamar = |args: Value| {
        let msg = json!({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"criar_ou_atualizar_laco","arguments":args}});
        let marco = super::protocolo::marco_de_escrita(&conn, &msg);
        let r = super::protocolo::chamar_em(&conn, json!(1), &msg["params"], agora);
        (r, super::protocolo::mudou_o_mural(&conn, marco))
    };
    let (r, mudou) = chamar(json!({"titulo":"Pagar","chaveExterna":"k1"}));
    assert_ne!(r["result"]["isError"], true);
    assert!(mudou);
    conn.execute_batch(
        "CREATE TRIGGER falha_titulo BEFORE UPDATE OF titulo ON lacos WHEN NEW.titulo = 'Falha'
         BEGIN SELECT RAISE(ABORT, 'falha de teste'); END;",
    )
    .unwrap();
    let (r, mudou) = chamar(json!({"titulo":"Falha","chaveExterna":"k1","pasta":casa.id}));
    assert_eq!(r["result"]["isError"], true);
    assert!(mudou, "houve gravacao antes do erro: o mural recebe o aviso");
    let pasta: Option<String> = conn.query_row("SELECT pasta_id FROM lacos WHERE chave_externa = 'k1'", [], |r| r.get(0)).unwrap();
    assert_eq!(pasta, None, "a pasta gravada antes do erro foi desfeita");
}

#[test]
fn migracao_de_v7_com_laco_e_pasta_chega_a_9_com_os_dados() {
    // Banco v7: o esquema de hoje sem o que as migrações 008 e 009 criam.
    let conn = Connection::open_in_memory().unwrap();
    migrar(&conn).unwrap();
    let casa = criar_pasta(&conn, "Casa").unwrap();
    let msg = json!({"name":"criar_ou_atualizar_laco","arguments":{"titulo":"Pagar luz","pasta":"Casa","tags":["contas"]}});
    let r = super::protocolo::chamar_em(&conn, json!(1), &msg, chrono::Utc::now());
    let id = r["result"]["structuredContent"]["dados"]["laco"]["id"].as_str().unwrap().to_string();
    conn.execute_batch("DROP TABLE mcp_tokens; DROP TABLE mcp_config; DROP TABLE tags_cadastro; PRAGMA user_version = 7;")
        .unwrap();

    migrar(&conn).unwrap();

    let versao: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
    assert_eq!(versao, crate::db::VERSAO_ATUAL_DO_BANCO);
    let laco = super::lacos::ler_um(&conn, &id).unwrap();
    assert_eq!(laco.titulo, "Pagar luz");
    assert_eq!(laco.tags, vec!["contas".to_string()]);
    assert_eq!(laco.pasta.map(|p| p.id), Some(casa.id));
    assert!(!tokens::ha_token_ativo(&conn).unwrap());
    tokens::criar_token(&conn, "Claude").unwrap();
    assert!(tokens::ha_token_ativo(&conn).unwrap());
}

#[test]
fn backup_nao_leva_os_tokens() {
    let pasta = std::env::temp_dir().join(format!("lembretes-backup-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&pasta).unwrap();
    let original = pasta.join("lembretes.db");
    let token = {
        let conn = crate::db::abrir_banco(&original).unwrap();
        criar_pasta(&conn, "Casa").unwrap();
        tokens::criar_token(&conn, "Claude").unwrap().token
    };
    let copia = pasta.join("lembretes-ultimo.db");
    std::fs::copy(&original, &copia).unwrap();

    tokens::apagar_tokens_da_copia(&copia).unwrap();

    let conn = Connection::open(&copia).unwrap();
    let restantes: i64 = conn.query_row("SELECT COUNT(id) FROM mcp_tokens", [], |r| r.get(0)).unwrap();
    assert_eq!(restantes, 0);
    let pastas: i64 = conn.query_row("SELECT COUNT(id) FROM pastas", [], |r| r.get(0)).unwrap();
    assert_eq!(pastas, 1, "o resto do backup fica");
    drop(conn);
    let bytes = std::fs::read(&copia).unwrap();
    assert!(!bytes.windows(token.len()).any(|w| w == token.as_bytes()), "o valor do token sumiu do arquivo");
    let antigo = pasta.join("antigo.db");
    Connection::open(&antigo).unwrap().execute_batch("CREATE TABLE lacos (id TEXT);").unwrap();
    tokens::apagar_tokens_da_copia(&antigo).expect("copia sem a tabela fica como esta");
    let _ = std::fs::remove_dir_all(&pasta);
}
