//! Servidor MCP Streamable HTTP em 127.0.0.1, sobre `std::net::TcpListener`.
//! Saiu o `tiny_http` porque ele não deixa pôr prazo de leitura no socket: um cliente com corpo
//! pendurado prendia a thread do servidor e, por ela, quem esperava o servidor desligar.
//! Aqui cada conexão tem thread própria com prazo de leitura e escrita, o laço de aceitar nunca
//! lê corpo, e desligar só espera esse laço (que sai na hora).
//!
//! Ordem das checagens (plano, item d): Host, Origin, OPTIONS, rota, token, método, tipo e corpo.
//! Nada do banco é lido antes de o token valer, e o token recebido nunca vai para resposta nem log.
use super::{protocolo, tokens};
use chrono::Utc;
use rusqlite::Connection;
use serde::Serialize;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

pub const LIMITE_CORPO: usize = 1024 * 1024;
const LIMITE_CABECALHO: usize = 16 * 1024;
const MAXIMO_CONEXOES: usize = 16;
pub const PRAZO_LEITURA: Duration = Duration::from_secs(5);
const PRAZO_PARAR: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "tipo", rename_all = "camelCase")]
pub enum EstadoServidorMcp {
    Desligado,
    Ligado { porta: u16, endereco: String },
    #[serde(rename_all = "camelCase")]
    PortaOcupada { porta: u16, outro_lembretes: bool },
    Erro { mensagem: String },
}

struct Rodando {
    parar: Arc<AtomicBool>,
    terminou: mpsc::Receiver<()>,
    porta: u16,
}

impl Rodando {
    /// Não fica preso a conexão nenhuma: o laço de aceitar sai assim que acorda, e a espera tem prazo.
    fn parar(self) {
        self.parar.store(true, Ordering::SeqCst);
        // Acorda o accept bloqueado com uma conexão a nós mesmos.
        let _ = TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], self.porta)), Duration::from_millis(300));
        let _ = self.terminou.recv_timeout(PRAZO_PARAR);
    }
}

/// Liga e desliga o servidor conforme existam tokens ativos (liga com o primeiro token, desliga
/// ao revogar o último). Porta ocupada não pula para outra: fica registrada no estado.
/// Lock sempre na ordem `rodando` e depois `db`; as conexões só pegam `db`.
/// Aviso às janelas depois de escrita com sucesso (no app: emite `lacos:mudou`).
pub type Notificador = Arc<dyn Fn() + Send + Sync>;

pub struct GerenteMcp {
    db: Arc<Mutex<Connection>>,
    notificar: Notificador,
    rodando: Mutex<Option<Rodando>>,
    estado: Mutex<EstadoServidorMcp>,
}

impl GerenteMcp {
    pub fn novo(db: Arc<Mutex<Connection>>) -> Self {
        Self { db, notificar: Arc::new(|| {}), rodando: Mutex::new(None), estado: Mutex::new(EstadoServidorMcp::Desligado) }
    }

    /// Define quem é avisado depois de cada escrita com sucesso. Chamar antes de `sincronizar`.
    pub fn com_notificador(mut self, notificar: Notificador) -> Self {
        self.notificar = notificar;
        self
    }

    pub fn estado(&self) -> EstadoServidorMcp {
        self.estado.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// Chamar sem segurar o lock do banco e fora da thread da interface (pode esperar a porta).
    pub fn sincronizar(&self) -> EstadoServidorMcp {
        let mut rodando = self.rodando.lock().unwrap_or_else(|e| e.into_inner());
        let leitura = {
            let conn = self.db.lock().unwrap_or_else(|e| e.into_inner());
            tokens::ha_token_ativo(&conn).and_then(|ativo| Ok((ativo, tokens::ler_porta(&conn)?)))
        };
        let novo = match leitura {
            Err(mensagem) => EstadoServidorMcp::Erro { mensagem },
            Ok((false, _)) => {
                if let Some(r) = rodando.take() {
                    r.parar();
                }
                EstadoServidorMcp::Desligado
            }
            Ok((true, porta)) => {
                if rodando.as_ref().map(|r| r.porta) != Some(porta) {
                    if let Some(r) = rodando.take() {
                        r.parar();
                    }
                    match ligar(self.db.clone(), porta, self.notificar.clone()) {
                        Ok(r) => {
                            *rodando = Some(r);
                            EstadoServidorMcp::Ligado { porta, endereco: endereco(porta) }
                        }
                        Err(estado) => estado,
                    }
                } else {
                    EstadoServidorMcp::Ligado { porta, endereco: endereco(porta) }
                }
            }
        };
        *self.estado.lock().unwrap_or_else(|e| e.into_inner()) = novo.clone();
        novo
    }

    pub fn desligar(&self) {
        if let Some(r) = self.rodando.lock().unwrap_or_else(|e| e.into_inner()).take() {
            r.parar();
        }
    }
}

impl Drop for GerenteMcp {
    fn drop(&mut self) {
        self.desligar();
    }
}

fn endereco(porta: u16) -> String {
    format!("http://127.0.0.1:{porta}/mcp")
}

fn ligar(db: Arc<Mutex<Connection>>, porta: u16, notificar: Notificador) -> Result<Rodando, EstadoServidorMcp> {
    let ouvinte = match TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], porta))) {
        Ok(o) => o,
        Err(_) => {
            return Err(EstadoServidorMcp::PortaOcupada { porta, outro_lembretes: porta_e_do_lembretes(porta) });
        }
    };
    let parar = Arc::new(AtomicBool::new(false));
    let (avisar, terminou) = mpsc::channel();
    let sinal = parar.clone();
    let abertas = Arc::new(AtomicUsize::new(0));
    thread::Builder::new()
        .name("mcp-http".into())
        .spawn(move || {
            for conexao in ouvinte.incoming() {
                if sinal.load(Ordering::SeqCst) {
                    break;
                }
                let Ok(conexao) = conexao else { continue };
                if abertas.fetch_add(1, Ordering::SeqCst) >= MAXIMO_CONEXOES {
                    abertas.fetch_sub(1, Ordering::SeqCst);
                    let _ = conexao.set_write_timeout(Some(PRAZO_LEITURA));
                    escrever(&conexao, &Resposta::erro(503, "Muitas conexoes abertas."));
                    continue;
                }
                let db = db.clone();
                let notificar = notificar.clone();
                let contador = abertas.clone();
                let iniciou = thread::Builder::new().name("mcp-http-conexao".into()).spawn(move || {
                    atender_conexao(conexao, &db, porta, &notificar);
                    contador.fetch_sub(1, Ordering::SeqCst);
                });
                if iniciou.is_err() {
                    // A thread não nasceu: a conexão já caiu junto com a closure; devolve a vaga.
                    abertas.fetch_sub(1, Ordering::SeqCst);
                }
            }
            drop(ouvinte);
            let _ = avisar.send(());
        })
        .map_err(|e| EstadoServidorMcp::Erro { mensagem: format!("Nao foi possivel iniciar o servidor MCP: {e}") })?;
    Ok(Rodando { parar, terminou, porta })
}

/// Quem está na porta responde `{"app":"lembretes"}` em `GET /saude`?
fn porta_e_do_lembretes(porta: u16) -> bool {
    let endereco = SocketAddr::from(([127, 0, 0, 1], porta));
    let Ok(mut conexao) = TcpStream::connect_timeout(&endereco, Duration::from_millis(500)) else {
        return false;
    };
    let _ = conexao.set_read_timeout(Some(Duration::from_millis(800)));
    let pedido = format!("GET /saude HTTP/1.1\r\nHost: 127.0.0.1:{porta}\r\nConnection: close\r\n\r\n");
    if conexao.write_all(pedido.as_bytes()).is_err() {
        return false;
    }
    let mut resposta = Vec::new();
    let _ = conexao.take(4096).read_to_end(&mut resposta);
    String::from_utf8_lossy(&resposta).contains("\"app\":\"lembretes\"")
}

pub struct Resposta {
    status: u16,
    corpo: String,
    extra: Option<(&'static str, &'static str)>,
}

impl Resposta {
    fn json(status: u16, corpo: String) -> Self {
        Self { status, corpo, extra: None }
    }
    fn erro(status: u16, mensagem: &str) -> Self {
        Self::json(status, json!({ "erro": mensagem }).to_string())
    }
    fn com(mut self, nome: &'static str, valor: &'static str) -> Self {
        self.extra = Some((nome, valor));
        self
    }
}

fn razao(status: u16) -> &'static str {
    match status {
        200 => "OK",
        202 => "Accepted",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        408 => "Request Timeout",
        411 => "Length Required",
        413 => "Payload Too Large",
        415 => "Unsupported Media Type",
        503 => "Service Unavailable",
        _ => "Internal Server Error",
    }
}

fn escrever(mut conexao: &TcpStream, r: &Resposta) {
    let mut cabeca = format!("HTTP/1.1 {} {}\r\nConnection: close\r\nContent-Length: {}\r\n", r.status, razao(r.status), r.corpo.len());
    if !r.corpo.is_empty() {
        cabeca.push_str("Content-Type: application/json; charset=utf-8\r\n");
    }
    if let Some((nome, valor)) = r.extra {
        cabeca.push_str(&format!("{nome}: {valor}\r\n"));
    }
    cabeca.push_str("\r\n");
    let _ = conexao.write_all(cabeca.as_bytes());
    let _ = conexao.write_all(r.corpo.as_bytes());
    let _ = conexao.flush();
}

struct Cabeca {
    metodo: String,
    caminho: String,
    cabecalhos: Vec<(String, String)>,
}

impl Cabeca {
    fn valor(&self, nome: &str) -> Option<&str> {
        self.cabecalhos.iter().find(|(n, _)| n.eq_ignore_ascii_case(nome)).map(|(_, v)| v.as_str())
    }
}

enum FalhaLeitura {
    Prazo,
    Invalida,
}

fn ler_cabeca(leitor: &mut BufReader<&TcpStream>) -> Result<Cabeca, FalhaLeitura> {
    let mut linhas = Vec::new();
    let mut total = 0;
    loop {
        let mut linha = String::new();
        let lidos = leitor.by_ref().take((LIMITE_CABECALHO - total + 1) as u64).read_line(&mut linha).map_err(|e| {
            if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) {
                FalhaLeitura::Prazo
            } else {
                FalhaLeitura::Invalida
            }
        })?;
        total += lidos;
        if lidos == 0 || total > LIMITE_CABECALHO {
            return Err(FalhaLeitura::Invalida);
        }
        let linha = linha.trim_end_matches(['\r', '\n']).to_string();
        if linha.is_empty() {
            break;
        }
        linhas.push(linha);
    }
    let mut partes = linhas.first().ok_or(FalhaLeitura::Invalida)?.split(' ');
    let metodo = partes.next().unwrap_or("").to_string();
    let caminho = partes.next().unwrap_or("").to_string();
    let cabecalhos = linhas[1..]
        .iter()
        .filter_map(|l| l.split_once(':').map(|(n, v)| (n.trim().to_string(), v.trim().to_string())))
        .collect();
    Ok(Cabeca { metodo, caminho, cabecalhos })
}

fn atender_conexao(conexao: TcpStream, db: &Mutex<Connection>, porta: u16, notificar: &Notificador) {
    let _ = conexao.set_read_timeout(Some(PRAZO_LEITURA));
    let _ = conexao.set_write_timeout(Some(PRAZO_LEITURA));
    let resposta = catch_unwind(AssertUnwindSafe(|| {
        let mut leitor = BufReader::new(&conexao);
        match ler_cabeca(&mut leitor) {
            Ok(cabeca) => atender(&cabeca, &mut leitor, db, porta, notificar),
            Err(FalhaLeitura::Prazo) => Some(Resposta::erro(408, "Tempo esgotado lendo o pedido.")),
            Err(FalhaLeitura::Invalida) => Some(Resposta::erro(400, "Pedido HTTP invalido.")),
        }
    }))
    .unwrap_or_else(|_| Some(Resposta::erro(500, "Falha interna no servidor MCP.")));
    if let Some(r) = resposta {
        escrever(&conexao, &r);
    }
}

pub fn host_valido(host: Option<&str>, porta: u16) -> bool {
    match host {
        Some(h) => h == format!("127.0.0.1:{porta}") || h == format!("localhost:{porta}"),
        None => false,
    }
}

fn atender(cabeca: &Cabeca, leitor: &mut impl Read, db: &Mutex<Connection>, porta: u16, notificar: &Notificador) -> Option<Resposta> {
    if !host_valido(cabeca.valor("Host"), porta) {
        return Some(Resposta::erro(403, "Host nao permitido."));
    }
    if cabeca.valor("Origin").is_some() {
        return Some(Resposta::erro(403, "Origin nao permitido."));
    }
    if cabeca.metodo == "OPTIONS" {
        return Some(Resposta::erro(403, "OPTIONS nao permitido."));
    }
    let caminho = cabeca.caminho.split('?').next().unwrap_or("");
    if caminho == "/saude" && cabeca.metodo == "GET" {
        return Some(Resposta::json(200, r#"{"app":"lembretes"}"#.into()));
    }
    if caminho != "/mcp" {
        return Some(Resposta::erro(404, "Rota inexistente. Use /mcp."));
    }

    let bearer = cabeca
        .valor("Authorization")
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(str::trim)
        .filter(|t| !t.is_empty());
    let token_id = match bearer {
        None => None,
        Some(valor) => {
            let conn = db.lock().unwrap_or_else(|e| e.into_inner());
            match tokens::id_do_token_ativo(&conn, valor) {
                Ok(id) => id,
                Err(_) => return Some(Resposta::erro(503, "Falha ao conferir o token. Tente de novo.")),
            }
        }
    };
    let Some(token_id) = token_id else {
        return Some(
            Resposta::erro(401, "Token ausente, desconhecido ou revogado. Gere outro em Conectar IA.").com("WWW-Authenticate", "Bearer"),
        );
    };

    if cabeca.metodo != "POST" {
        return Some(Resposta::erro(405, "Metodo nao permitido. Use POST.").com("Allow", "POST"));
    }
    let tipo = cabeca.valor("Content-Type").unwrap_or_default().to_ascii_lowercase();
    if !tipo.starts_with("application/json") {
        return Some(Resposta::erro(415, "Content-Type precisa ser application/json."));
    }
    let Some(tamanho) = cabeca.valor("Content-Length").and_then(|v| v.parse::<usize>().ok()) else {
        return Some(Resposta::erro(411, "Informe Content-Length."));
    };
    if tamanho > LIMITE_CORPO {
        return Some(Resposta::erro(413, "Corpo acima de 1 MB."));
    }
    let mut corpo = vec![0u8; tamanho];
    if let Err(e) = leitor.read_exact(&mut corpo) {
        return Some(if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) {
            Resposta::erro(408, "Tempo esgotado lendo o corpo.")
        } else {
            Resposta::erro(400, "Corpo incompleto.")
        });
    }

    let Ok(mensagem) = serde_json::from_slice::<Value>(&corpo) else {
        return Some(Resposta::json(400, protocolo::erro_de_parse().to_string()));
    };
    let conn = db.lock().unwrap_or_else(|e| e.into_inner());
    let _ = tokens::marcar_uso(&conn, &token_id, Utc::now());
    // O panic fica contido aqui dentro, com o guard ainda vivo: o lock do banco não envenena.
    let marco = protocolo::marco_de_escrita(&conn, &mensagem);
    let resposta = catch_unwind(AssertUnwindSafe(|| protocolo::despachar(&conn, &mensagem)));
    let mudou = protocolo::mudou_o_mural(&conn, marco);
    drop(conn);
    // Aviso fora do lock do banco: a janela que recarrega pega o banco livre.
    if mudou {
        notificar();
    }
    match resposta {
        Ok(Some(r)) => Some(Resposta::json(200, r.to_string())),
        Ok(None) => Some(Resposta::json(202, String::new())),
        Err(_) => {
            let id = mensagem.get("id").cloned().unwrap_or(Value::Null);
            let erro = json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32603, "message": "Internal error" } });
            Some(Resposta::json(500, erro.to_string()))
        }
    }
}
