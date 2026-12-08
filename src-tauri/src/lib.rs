mod db;
mod mcp;
mod updater;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use db::{AtualizarLacoInput, Laco, NovoLacoInput};
use updater::{InfoAtualizacao, NovidadesPosAtualizacao};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use uuid::Uuid;

const ENDPOINT_INSTANCIA_UNICA: &str = "127.0.0.1:49871";
const TRAY_ICON_RGBA: &[u8] = include_bytes!("../icons/tray-icon.rgba");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreferenciasJanela {
    modo_atalho: String,
    #[serde(default = "aparencia_padrao")]
    aparencia_widget: String,
}

impl Default for PreferenciasJanela {
    fn default() -> Self {
        Self {
            modo_atalho: "flutuante".to_string(),
            aparencia_widget: aparencia_padrao(),
        }
    }
}

fn aparencia_padrao() -> String {
    "barrinha".to_string()
}

fn normalizar_aparencia(aparencia: &str) -> String {
    if aparencia == "circulo" {
        "circulo".to_string()
    } else {
        aparencia_padrao()
    }
}

/// Tamanho logico da janela do atalho: barrinha 228x48, circulo 52x52 (espelha tamanhoJanelaAtalho em src/contracts/pilulaBarrinha.ts).
fn tamanho_widget(aparencia: &str) -> (f64, f64) {
    if aparencia == "circulo" {
        (52.0, 52.0)
    } else {
        (228.0, 48.0)
    }
}

/// Troca o tamanho da janela do atalho ancorando pelo canto mais perto da borda e sem sair do monitor.
fn aplicar_tamanho_widget(app: &AppHandle, aparencia: &str) {
    let Some(widget) = app.get_webview_window("widget") else {
        return;
    };
    let escala = widget.scale_factor().unwrap_or(1.0);
    let (largura, altura) = tamanho_widget(aparencia);
    let novo_w = (largura * escala).round() as i32;
    let novo_h = (altura * escala).round() as i32;
    let pos = widget.outer_position().ok();
    let tam = widget.outer_size().ok();
    let monitor = widget.current_monitor().ok().flatten();
    let _ = widget.set_size(tauri::LogicalSize::new(largura, altura));
    let (Some(pos), Some(tam)) = (pos, tam) else {
        return;
    };
    let (mut x, mut y) = (pos.x, pos.y);
    if let Some(m) = monitor {
        let (mx, my) = (m.position().x, m.position().y);
        let (mw, mh) = (m.size().width as i32, m.size().height as i32);
        if pos.x + tam.width as i32 / 2 > mx + mw / 2 {
            x = pos.x + tam.width as i32 - novo_w;
        }
        if pos.y + tam.height as i32 / 2 > my + mh / 2 {
            y = pos.y + tam.height as i32 - novo_h;
        }
        x = x.clamp(mx, (mx + mw - novo_w).max(mx));
        y = y.clamp(my, (my + mh - novo_h).max(my));
    }
    let _ = widget.set_position(tauri::PhysicalPosition::new(x, y));
}

struct AppState {
    db: Arc<Mutex<Connection>>,
    mcp: mcp::http::GerenteMcp,
    pasta_dados: PathBuf,
    pasta_imagens: PathBuf,
    caminho_prefs: PathBuf,
    modo_atalho: Mutex<String>,
    aparencia_widget: Mutex<String>,
}

fn ler_prefs_janela(caminho: &Path) -> PreferenciasJanela {
    fs::read_to_string(caminho)
        .ok()
        .and_then(|s| serde_json::from_str::<PreferenciasJanela>(&s).ok())
        .unwrap_or_default()
}

fn gravar_prefs_janela(caminho: &Path, modo: &str, aparencia: &str) {
    let dados = PreferenciasJanela {
        modo_atalho: modo.to_string(),
        aparencia_widget: aparencia.to_string(),
    };
    if let Ok(json) = serde_json::to_string_pretty(&dados) {
        let _ = fs::write(caminho, json);
    }
}

fn aplicar_visibilidade_widget(app: &AppHandle, modo: &str) {
    if let Some(widget) = app.get_webview_window("widget") {
        let _ = widget.set_skip_taskbar(true);
        if modo == "barra" {
            let _ = widget.hide();
        } else {
            let _ = widget.show();
        }
    }
}

fn mostrar_mural(app: &AppHandle, focar_novo: bool, alternar_se_focado: bool) {
    if let Some(janela) = app.get_webview_window("main") {
        let visivel = janela.is_visible().unwrap_or(false);
        let minimizada = janela.is_minimized().unwrap_or(false);
        let focada = janela.is_focused().unwrap_or(false);

        if alternar_se_focado && !focar_novo && visivel && !minimizada && focada {
            let _ = janela.hide();
            return;
        }

        let _ = janela.unminimize();
        let _ = janela.show();
        let _ = janela.set_focus();
        if focar_novo {
            let _ = janela.emit("mural:focar-novo-laco", ());
        }
    }
}

#[tauri::command]
fn listar_lacos(state: State<'_, AppState>) -> Result<Vec<Laco>, String> {
    let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
    db::listar_lacos(&conn)
}

#[tauri::command]
fn conta_sincronizada(state: State<'_, AppState>) -> Result<Option<String>, String> {
    let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
    db::conta_sincronizada(&conn)
}

#[tauri::command]
async fn vincular_conta(app: AppHandle, uid: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let estado = app.state::<AppState>();
        let conn = estado.db.lock().unwrap_or_else(|e| e.into_inner());
        db::vincular_conta_com_backup(&conn, &uid, &estado.pasta_dados.join("backups"))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn versao_externa_banco(state: State<'_, AppState>) -> Result<i64, String> {
    let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
    conn.query_row("PRAGMA data_version", [], |linha| linha.get(0)).map_err(|e| e.to_string())
}

#[tauri::command]
fn registrar_notificacao_local(
    state: State<'_, AppState>,
    id: String,
    lembrar_em: String,
    notificado_em: String,
) -> Result<bool, String> {
    let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
    db::registrar_notificacao_local(&conn, &id, &lembrar_em, &notificado_em)
}

#[tauri::command]
async fn listar_para_sincronizar(app: AppHandle, uid: String) -> Result<Vec<Laco>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        db::listar_para_sincronizar(&conn, &uid)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn aplicar_laco_remoto(
    app: AppHandle,
    uid: String,
    laco: Laco,
    versao_esperada: Option<i64>,
    data_esperada: Option<String>,
) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let alterado = {
            let state = app.state::<AppState>();
            let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
            db::aplicar_laco_remoto(&conn, &uid, laco, versao_esperada, data_esperada)?
        };
        if alterado {
            let _ = app.emit("lacos:mudou", ());
        }
        Ok(alterado)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn listar_pastas_para_sincronizar(app: AppHandle, uid: String) -> Result<db::PastasParaSincronizar, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        db::listar_pastas_para_sincronizar(&conn, &uid)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn aplicar_pasta_remota(app: AppHandle, uid: String, pasta: db::Pasta) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let alterado = {
            let state = app.state::<AppState>();
            let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
            db::aplicar_pasta_remota(&conn, &uid, pasta)?
        };
        if alterado {
            let _ = app.emit("lacos:mudou", ());
        }
        Ok(alterado)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn listar_tags_para_sincronizar(app: AppHandle, uid: String) -> Result<Vec<db::TagCadastrada>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let conn = state.db.lock().map_err(|_| "Banco ocupado".to_string())?;
        db::listar_tags_para_sincronizar(&conn, &uid)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn aplicar_tag_remota(app: AppHandle, uid: String, tag: db::TagCadastrada) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let alterado = {
            let state = app.state::<AppState>();
            let conn = state.db.lock().map_err(|_| "Banco ocupado".to_string())?;
            db::aplicar_tag_remota(&conn, &uid, tag)?
        };
        if alterado {
            let _ = app.emit("lacos:mudou", ());
        }
        Ok(alterado)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn aplicar_vinculo_remoto(
    app: AppHandle,
    uid: String,
    laco_id: String,
    pasta_id: Option<String>,
    atualizado_em: String,
) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let alterado = {
            let state = app.state::<AppState>();
            let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
            db::aplicar_vinculo_remoto(&conn, &uid, &laco_id, pasta_id, &atualizado_em)?
        };
        if alterado {
            let _ = app.emit("lacos:mudou", ());
        }
        Ok(alterado)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn ler_imagem_sincronizacao(app: AppHandle, nome: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (id, extensao) = nome.rsplit_once('.').ok_or("Nome de imagem inválido")?;
        if Uuid::parse_str(id).is_err() || extensao.is_empty() || extensao.len() > 16
            || !extensao.bytes().all(|byte| byte.is_ascii_alphanumeric()) {
            return Err("Nome de imagem inválido".into());
        }
        let estado = app.state::<AppState>();
        let pasta = estado.pasta_imagens.canonicalize().map_err(|e| e.to_string())?;
        let arquivo = pasta.join(&nome).canonicalize().map_err(|e| e.to_string())?;
        if arquivo.parent() != Some(pasta.as_path()) {
            return Err("Imagem fora da pasta dos Lembretes".into());
        }
        let bytes = fs::read(arquivo).map_err(|e| e.to_string())?;
        Ok(STANDARD.encode(bytes))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn criar_laco(
    app: AppHandle,
    state: State<'_, AppState>,
    input: NovoLacoInput,
) -> Result<Laco, String> {
    let laco = {
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        db::criar_laco(&conn, input)?
    };
    let _ = app.emit("lacos:mudou", ());
    Ok(laco)
}

#[tauri::command]
fn atualizar_laco(
    app: AppHandle,
    state: State<'_, AppState>,
    input: AtualizarLacoInput,
) -> Result<Laco, String> {
    let laco = {
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        db::atualizar_laco(&conn, input)?
    };
    let _ = app.emit("lacos:mudou", ());
    Ok(laco)
}

#[tauri::command]
fn desfazer_laco(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Laco, String> {
    let laco = {
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        db::desfazer_laco(&conn, &id)?
    };
    let _ = app.emit("lacos:mudou", ());
    Ok(laco)
}

#[tauri::command]
fn reamarrar_laco(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Laco, String> {
    let laco = {
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        db::reamarrar_laco(&conn, &id)?
    };
    let _ = app.emit("lacos:mudou", ());
    Ok(laco)
}

#[tauri::command]
fn listar_tags_cadastro(state: State<'_, AppState>) -> Result<Vec<db::TagCadastrada>, String> {
    let conn = state.db.lock().map_err(|_| "Banco ocupado".to_string())?;
    db::listar_tags_cadastro(&conn)
}

#[tauri::command]
fn salvar_tag_cadastro(
    state: State<'_, AppState>,
    chave: String,
    nome: String,
    icone: Option<String>,
) -> Result<db::TagCadastrada, String> {
    let conn = state.db.lock().map_err(|_| "Banco ocupado".to_string())?;
    db::salvar_tag_cadastro(&conn, &chave, &nome, icone.as_deref())
}

#[tauri::command]
fn renomear_tag_cadastro(
    state: State<'_, AppState>,
    de_chave: String,
    para_chave: String,
    para_nome: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|_| "Banco ocupado".to_string())?;
    db::renomear_tag_cadastro(&conn, &de_chave, &para_chave, &para_nome)
}

#[tauri::command]
fn apagar_tag_cadastro(state: State<'_, AppState>, chave: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|_| "Banco ocupado".to_string())?;
    db::apagar_tag_cadastro(&conn, &chave)
}

#[tauri::command]
fn listar_tokens_mcp(state: State<'_, AppState>) -> Result<Vec<mcp::tokens::TokenMcp>, String> {
    let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
    mcp::tokens::listar_tokens(&conn)
}

#[tauri::command]
async fn criar_token_mcp(app: AppHandle, nome: String) -> Result<mcp::tokens::TokenMcp, String> {
    let token = {
        let state = app.state::<AppState>();
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        mcp::tokens::criar_token(&conn, &nome)?
    };
    // Liga o servidor se este for o primeiro token ativo (fora do lock do banco e da interface).
    sincronizar_mcp(app).await;
    Ok(token)
}

/// Liga, religa ou desliga o MCP numa thread de bloqueio: esperar a porta nunca trava a interface.
async fn sincronizar_mcp(app: AppHandle) -> mcp::http::EstadoServidorMcp {
    let resultado = tauri::async_runtime::spawn_blocking(move || app.state::<AppState>().mcp.sincronizar()).await;
    resultado.unwrap_or_else(|e| mcp::http::EstadoServidorMcp::Erro { mensagem: format!("Falha ao ligar o servidor MCP: {e}") })
}

#[tauri::command]
async fn revogar_token_mcp(app: AppHandle, id: String) -> Result<(), String> {
    {
        let state = app.state::<AppState>();
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        mcp::tokens::revogar_token(&conn, &id)?;
    }
    // Desliga o servidor se era o último token ativo.
    sincronizar_mcp(app).await;
    Ok(())
}

#[tauri::command]
async fn estado_servidor_mcp(app: AppHandle) -> Result<mcp::http::EstadoServidorMcp, String> {
    Ok(app.state::<AppState>().mcp.estado())
}

/// Grava a porta (1024 a 65535) e religa o servidor nela, se houver token ativo.
#[tauri::command]
async fn definir_porta_mcp(app: AppHandle, porta: u16) -> Result<mcp::http::EstadoServidorMcp, String> {
    {
        let state = app.state::<AppState>();
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        mcp::tokens::gravar_porta(&conn, porta)?;
    }
    Ok(sincronizar_mcp(app).await)
}

/// Prévia antes de gravar (a tela pede confirmação): onde grava e o trecho, com o token oculto.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PreviaConexaoCliente {
    caminho: Option<String>,
    existe: bool,
    trecho: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ConexaoCliente {
    caminho: String,
    backup: Option<String>,
    mensagem: String,
}

fn nome_token_cliente(cliente: &str) -> Result<&'static str, String> {
    match cliente {
        "claudeDesktop" => Ok("Claude Desktop"),
        "codex" => Ok("Codex"),
        _ => Err("Ferramenta desconhecida.".to_string()),
    }
}

fn caminho_cliente(cliente: &str, bases: &mcp::clientes::Bases) -> Option<PathBuf> {
    if cliente == "codex" {
        Some(mcp::clientes::caminho_codex(bases))
    } else {
        mcp::clientes::caminho_claude_desktop(bases)
    }
}

fn exe_atual() -> Result<String, String> {
    std::env::current_exe()
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| format!("Não foi possível achar o lembretes.exe: {e}"))
}

#[tauri::command]
fn previa_conexao_cliente_ia(state: State<'_, AppState>, cliente: String) -> Result<PreviaConexaoCliente, String> {
    nome_token_cliente(&cliente)?;
    let bases = mcp::clientes::Bases::do_sistema()?;
    let caminho = caminho_cliente(&cliente, &bases);
    let oculto = "lmb_...";
    let trecho = if cliente == "codex" {
        let porta = mcp::tokens::ler_porta(&state.db.lock().unwrap_or_else(|e| e.into_inner()))?;
        mcp::clientes::bloco_codex(&format!("http://127.0.0.1:{porta}/mcp"), oculto)
    } else {
        let entrada = serde_json::json!({ "mcpServers": { "lembretes": mcp::clientes::entrada_claude_desktop(&exe_atual()?, oculto) } });
        serde_json::to_string_pretty(&entrada).map_err(|e| e.to_string())?
    };
    Ok(PreviaConexaoCliente {
        existe: caminho.as_ref().is_some_and(|c| c.exists()),
        caminho: caminho.map(|c| c.to_string_lossy().into_owned()),
        trecho,
    })
}

/// Grava a configuração da ferramenta com o token que leva o nome dela (cria se faltar).
#[tauri::command]
async fn conectar_cliente_ia(app: AppHandle, cliente: String) -> Result<ConexaoCliente, String> {
    let nome = nome_token_cliente(&cliente)?;
    let bases = mcp::clientes::Bases::do_sistema()?;
    let caminho = caminho_cliente(&cliente, &bases)
        .ok_or("Não achei o Claude Desktop neste PC. Instale e abra uma vez, depois tente de novo.")?;
    let (token, porta) = {
        let state = app.state::<AppState>();
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        let existente = mcp::tokens::listar_tokens(&conn)?.into_iter().find(|t| t.nome == nome);
        let token = match existente {
            Some(t) => t,
            None => mcp::tokens::criar_token(&conn, nome)?,
        };
        (token, mcp::tokens::ler_porta(&conn)?)
    };
    let backup = if cliente == "codex" {
        mcp::clientes::conectar_codex(&caminho, &format!("http://127.0.0.1:{porta}/mcp"), &token.token)?
    } else {
        mcp::clientes::conectar_claude_desktop(&caminho, &exe_atual()?, &token.token)?
    };
    sincronizar_mcp(app).await;
    let mensagem = if cliente == "codex" {
        "Codex conectado. Abra uma conversa nova no Codex para ele ver o Lembretes."
    } else {
        "Claude Desktop conectado. Feche e abra o Claude Desktop para ele ver o Lembretes."
    };
    Ok(ConexaoCliente {
        caminho: caminho.to_string_lossy().into_owned(),
        backup: backup.map(|b| b.to_string_lossy().into_owned()),
        mensagem: mensagem.to_string(),
    })
}

/// `lembretes.exe --mcp-ponte`: MCP stdio para o Claude Desktop, sem janela, sem bandeja, sem
/// atalho e sem disputar a instância única. O banco é o mesmo do app (ou LEMBRETES_DB_PATH,
/// igual ao servidor Node).
pub fn rodar_ponte_mcp() -> i32 {
    let caminho = match std::env::var_os("LEMBRETES_DB_PATH") {
        Some(p) => PathBuf::from(p),
        None => {
            let base = std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_default();
            base.join("com.mayconrocha.lembretes").join("lembretes.db")
        }
    };
    if let Some(pasta) = caminho.parent() {
        let _ = fs::create_dir_all(pasta);
    }
    let conn = match db::abrir_banco(&caminho) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("{e}");
            return 1;
        }
    };
    let _ = conn.busy_timeout(std::time::Duration::from_secs(5));
    let token = std::env::var("LEMBRETES_TOKEN").ok();
    let entrada = std::io::stdin();
    let saida = std::io::stdout();
    mcp::ponte::rodar(&conn, token.as_deref(), entrada.lock(), saida.lock(), || {
        if let Ok(mut s) = TcpStream::connect(ENDPOINT_INSTANCIA_UNICA) {
            let _ = s.write_all(b"RECARREGAR\n");
        }
    })
}

#[tauri::command]
fn listar_pastas(state: State<'_, AppState>) -> Result<Vec<db::Pasta>, String> {
    let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
    db::listar_pastas(&conn)
}

#[tauri::command]
fn criar_pasta(app: AppHandle, state: State<'_, AppState>, nome: String) -> Result<db::Pasta, String> {
    let pasta = {
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        db::criar_pasta(&conn, &nome)?
    };
    let _ = app.emit("lacos:mudou", ());
    Ok(pasta)
}

#[tauri::command]
fn renomear_pasta(app: AppHandle, state: State<'_, AppState>, id: String, nome: String) -> Result<db::Pasta, String> {
    let pasta = {
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        db::renomear_pasta(&conn, &id, &nome)?
    };
    let _ = app.emit("lacos:mudou", ());
    Ok(pasta)
}

/// Os laços da pasta voltam para Sem pasta na mesma transação; nenhum laço é apagado.
#[tauri::command]
fn apagar_pasta(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        db::apagar_pasta(&conn, &id)?;
    }
    let _ = app.emit("lacos:mudou", ());
    Ok(())
}

#[tauri::command]
fn excluir_laco(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let conn = state.db.lock().unwrap_or_else(|e| e.into_inner());
        db::excluir_laco(&conn, &id)?;
    }
    let _ = app.emit("lacos:mudou", ());
    Ok(())
}

#[tauri::command]
fn salvar_imagem_base64(
    state: State<'_, AppState>,
    nome: String,
    data_url: String,
) -> Result<String, String> {
    let payload = data_url
        .split_once(',')
        .map(|(_, b64)| b64)
        .unwrap_or(&data_url);
    let bytes = STANDARD
        .decode(payload)
        .map_err(|e| format!("Imagem base64 invalida: {e}"))?;

    let extensao = PathBuf::from(&nome)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("png")
        .to_string();
    let nome_arquivo = format!("{}.{}", Uuid::new_v4(), extensao);
    let destino = state.pasta_imagens.join(nome_arquivo);

    fs::write(&destino, bytes).map_err(|e| format!("Falha ao gravar imagem: {e}"))?;
    Ok(destino.to_string_lossy().to_string())
}

#[tauri::command]
fn abrir_mural(app: AppHandle, focar_novo_laco: bool) {
    mostrar_mural(&app, focar_novo_laco, true);
}

#[tauri::command]
fn obter_modo_atalho(state: State<'_, AppState>) -> String {
    state
        .modo_atalho
        .lock()
        .map(|m| m.clone())
        .unwrap_or_else(|_| "flutuante".to_string())
}

#[tauri::command]
fn definir_modo_atalho(
    app: AppHandle,
    state: State<'_, AppState>,
    modo: String,
) -> Result<String, String> {
    let normalizado = if modo == "barra" {
        "barra".to_string()
    } else {
        "flutuante".to_string()
    };
    {
        let mut atual = state
            .modo_atalho
            .lock()
            .map_err(|_| "Estado ocupado".to_string())?;
        *atual = normalizado.clone();
    }
    let aparencia = obter_aparencia_widget(state.clone());
    gravar_prefs_janela(&state.caminho_prefs, &normalizado, &aparencia);
    aplicar_visibilidade_widget(&app, &normalizado);
    let _ = app.emit("atalho:mudou", normalizado.clone());
    Ok(normalizado)
}

#[tauri::command]
fn obter_aparencia_widget(state: State<'_, AppState>) -> String {
    state
        .aparencia_widget
        .lock()
        .map(|a| a.clone())
        .unwrap_or_else(|_| aparencia_padrao())
}

#[tauri::command]
fn definir_aparencia_widget(
    app: AppHandle,
    state: State<'_, AppState>,
    aparencia: String,
) -> Result<String, String> {
    let normalizado = normalizar_aparencia(&aparencia);
    {
        let mut atual = state
            .aparencia_widget
            .lock()
            .map_err(|_| "Estado ocupado".to_string())?;
        *atual = normalizado.clone();
    }
    let modo = obter_modo_atalho(state.clone());
    gravar_prefs_janela(&state.caminho_prefs, &modo, &normalizado);
    aplicar_tamanho_widget(&app, &normalizado);
    let _ = app.emit("widget:aparencia", normalizado.clone());
    Ok(normalizado)
}

#[tauri::command]
fn mostrar_menu_widget(app: AppHandle) -> Result<(), String> {
    if let Some(widget) = app.get_webview_window("widget") {
        let item_abrir =
            MenuItem::with_id(&app, "ctx_abrir", "Abrir Lembretes", true, None::<&str>)
                .map_err(|e| e.to_string())?;
        let item_barra = MenuItem::with_id(
            &app,
            "ctx_barra",
            "Mover para dentro da barra de ferramentas",
            true,
            None::<&str>,
        )
        .map_err(|e| e.to_string())?;
        let rotulo_aparencia = if obter_aparencia_widget(app.state::<AppState>()) == "circulo" {
            "Usar a barrinha"
        } else {
            "Usar o círculo"
        };
        let item_aparencia =
            MenuItem::with_id(&app, "ctx_aparencia", rotulo_aparencia, true, None::<&str>)
                .map_err(|e| e.to_string())?;
        let item_sair = MenuItem::with_id(&app, "ctx_sair", "Sair", true, None::<&str>)
            .map_err(|e| e.to_string())?;
        let menu = Menu::with_items(&app, &[&item_abrir, &item_aparencia, &item_barra, &item_sair])
            .map_err(|e| e.to_string())?;
        widget.popup_menu(&menu).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Le a cor media logo em volta da janela da bolinha, para ela se adaptar ao que esta atras.
/// So le um anel de 8 pixels fora da janela (nunca a propria bolinha), sem captura de tela e sem guardar nada.
#[tauri::command]
fn amostrar_cor_fundo_widget(app: AppHandle) -> Option<[u8; 3]> {
    let widget = app.get_webview_window("widget")?;
    if !widget.is_visible().unwrap_or(false) {
        return None;
    }
    let pos = widget.outer_position().ok()?;
    let tam = widget.outer_size().ok()?;
    let (x0, y0) = (pos.x, pos.y);
    let (x1, y1) = (pos.x + tam.width as i32, pos.y + tam.height as i32);
    let (mx, my) = ((x0 + x1) / 2, (y0 + y1) / 2);
    let folga = 6;
    let pontos = [
        (x0 - folga, my),
        (x1 + folga, my),
        (mx, y0 - folga),
        (mx, y1 + folga),
        (x0 - folga, y0 - folga),
        (x1 + folga, y0 - folga),
        (x0 - folga, y1 + folga),
        (x1 + folga, y1 + folga),
    ];
    ler_media_pixels(&pontos)
}

#[cfg(target_os = "windows")]
fn ler_media_pixels(pontos: &[(i32, i32)]) -> Option<[u8; 3]> {
    use windows_sys::Win32::Graphics::Gdi::{GetDC, GetPixel, ReleaseDC, CLR_INVALID};
    unsafe {
        let hdc = GetDC(std::ptr::null_mut());
        if hdc.is_null() {
            return None;
        }
        let (mut r, mut g, mut b, mut n) = (0u32, 0u32, 0u32, 0u32);
        for &(x, y) in pontos {
            let cor = GetPixel(hdc, x, y);
            if cor == CLR_INVALID {
                continue;
            }
            r += cor & 0xFF;
            g += (cor >> 8) & 0xFF;
            b += (cor >> 16) & 0xFF;
            n += 1;
        }
        ReleaseDC(std::ptr::null_mut(), hdc);
        if n == 0 {
            return None;
        }
        Some([(r / n) as u8, (g / n) as u8, (b / n) as u8])
    }
}

#[cfg(not(target_os = "windows"))]
fn ler_media_pixels(_pontos: &[(i32, i32)]) -> Option<[u8; 3]> {
    None
}

#[tauri::command]
fn abrir_config_barra_windows() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg("ms-settings:taskbar")
            .spawn()
            .map_err(|e| format!("Falha ao abrir configuracoes da barra: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
async fn verificar_atualizacao() -> Result<InfoAtualizacao, String> {
    tauri::async_runtime::spawn_blocking(updater::consultar_github_latest)
        .await
        .map_err(|e| format!("Falha interna ao verificar versao: {e}"))?
}

#[tauri::command]
async fn instalar_atualizacao(
    app: AppHandle,
    state: State<'_, AppState>,
    nova_versao: String,
    notas: String,
    download_url: String,
    tamanho_bytes: u64,
) -> Result<(), String> {
    let pasta_dados = state.pasta_dados.clone();
    tauri::async_runtime::spawn_blocking(move || {
        updater::executar_download_e_reinicio(
            &app,
            &pasta_dados,
            &nova_versao,
            &notas,
            &download_url,
            tamanho_bytes,
        )
    })
    .await
    .map_err(|e| format!("Falha ao executar atualizador: {e}"))?
}

#[tauri::command]
fn obter_novidades_pos_atualizacao(state: State<'_, AppState>) -> Option<NovidadesPosAtualizacao> {
    updater::ler_novidades_pos_atualizacao(&state.pasta_dados)
}

#[tauri::command]
fn confirmar_leitura_novidades(state: State<'_, AppState>) {
    updater::limpar_novidades_pos_atualizacao(&state.pasta_dados);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // O atalho da area de trabalho passa --novo: com a tecla Ctrl+Alt+L do proprio atalho,
    // o Windows abre o app fechado ou, se ja estiver aberto, avisa esta instancia para amarrar um laco novo.
    let pediu_novo = std::env::args().any(|a| a == "--novo");

    let listener_unico = match TcpListener::bind(ENDPOINT_INSTANCIA_UNICA) {
        Ok(l) => l,
        Err(_) => {
            if let Ok(mut stream) = TcpStream::connect(ENDPOINT_INSTANCIA_UNICA) {
                let comando: &[u8] = if pediu_novo { b"NOVO\n" } else { b"ABRIR\n" };
                let _ = stream.write_all(comando);
            }
            return;
        }
    };

    let atalho_padrao = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyL);

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if shortcut == &atalho_padrao && event.state() == ShortcutState::Pressed {
                        mostrar_mural(app, true, false);
                    }
                })
                .build(),
        )
        .on_menu_event(|app, ev| match ev.id.as_ref() {
            "abrir" | "ctx_abrir" => mostrar_mural(app, false, false),
            "novo" => mostrar_mural(app, true, false),
            "ctx_barra" => {
                let state = app.state::<AppState>();
                let _ = definir_modo_atalho(app.clone(), state, "barra".to_string());
            }
            "alternar_modo" => {
                let state = app.state::<AppState>();
                let proximo = if obter_modo_atalho(state.clone()) == "barra" {
                    "flutuante"
                } else {
                    "barra"
                };
                let _ = definir_modo_atalho(app.clone(), state, proximo.to_string());
            }
            "ctx_aparencia" => {
                let state = app.state::<AppState>();
                let proxima = if obter_aparencia_widget(state.clone()) == "circulo" {
                    "barrinha"
                } else {
                    "circulo"
                };
                let _ = definir_aparencia_widget(app.clone(), state, proxima.to_string());
            }
            "sair" | "ctx_sair" => app.exit(0),
            _ => {}
        })
        .setup(move |app| {
            updater::limpar_binario_antigo();

            let handle_ipc = app.handle().clone();
            thread::spawn(move || {
                for conexao in listener_unico.incoming().flatten() {
                    let mut leitor = BufReader::new(conexao);
                    let mut comando = String::new();
                    let _ = leitor.read_line(&mut comando);
                    let cmd = comando.trim();
                    if cmd == "SAIR" {
                        handle_ipc.exit(0);
                        break;
                    }
                    if cmd == "RECARREGAR" {
                        let _ = handle_ipc.emit("lacos:mudou", ());
                        continue;
                    }
                    mostrar_mural(&handle_ipc, cmd == "NOVO", false);
                }
            });

            let pasta_dados = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Sem pasta de dados: {e}"))?;
            fs::create_dir_all(&pasta_dados)?;
            let pasta_imagens = pasta_dados.join("imagens");
            fs::create_dir_all(&pasta_imagens)?;
            let pasta_backups = pasta_dados.join("backups");
            fs::create_dir_all(&pasta_backups)?;

            let caminho_prefs = pasta_dados.join("preferencias_janela.json");
            let prefs_iniciais = ler_prefs_janela(&caminho_prefs);

            let caminho_banco = pasta_dados.join("lembretes.db");
            if let Ok(meta) = fs::metadata(&caminho_banco) {
                if meta.len() > 0 {
                    let destino = pasta_backups.join("lembretes-ultimo.db");
                    if fs::copy(&caminho_banco, &destino).is_ok() {
                        // Backup não leva token do Conectar IA (docs/plano-conectar-ia.md).
                        let _ = mcp::tokens::apagar_tokens_da_copia(&destino);
                    }
                }
            }
            let conn = db::abrir_banco(&caminho_banco)?;
            let db = Arc::new(Mutex::new(conn));
            let app_avisos = app.handle().clone();
            let gerente_mcp = mcp::http::GerenteMcp::novo(db.clone()).com_notificador(Arc::new(move || {
                let _ = app_avisos.emit("lacos:mudou", ());
            }));

            app.manage(AppState {
                db,
                mcp: gerente_mcp,
                pasta_dados,
                pasta_imagens,
                caminho_prefs,
                modo_atalho: Mutex::new(prefs_iniciais.modo_atalho.clone()),
                aparencia_widget: Mutex::new(normalizar_aparencia(&prefs_iniciais.aparencia_widget)),
            });

            // Liga o MCP local junto com o app se houver token ativo, fora da thread da interface;
            // porta ocupada fica no estado para a tela.
            let app_mcp = app.handle().clone();
            thread::spawn(move || {
                app_mcp.state::<AppState>().mcp.sincronizar();
            });

            // As janelas nascem so agora, com o banco ja no estado do app. Se nascessem pela
            // configuracao (antes do setup), a tela podia chamar listar_lacos antes do .manage()
            // e abrir com o mural vazio. Por isso elas tem "create": false no tauri.conf.json.
            let configs: Vec<_> = app.config().app.windows.clone();
            for config in configs.iter().filter(|c| !c.create) {
                tauri::WebviewWindowBuilder::from_config(app.handle(), config)?.build()?;
            }

            aplicar_tamanho_widget(app.handle(), &normalizar_aparencia(&prefs_iniciais.aparencia_widget));
            aplicar_visibilidade_widget(app.handle(), &prefs_iniciais.modo_atalho);

            // Pode falhar quando o atalho da area de trabalho ja reservou Ctrl+Alt+L no Windows;
            // nesse caso a tecla chega pelo comando NOVO da instancia unica, com o mesmo efeito.
            let _ = app.global_shortcut().register(atalho_padrao);
            if pediu_novo {
                mostrar_mural(app.handle(), true, false);
            }

            let item_abrir = MenuItem::with_id(app, "abrir", "Abrir Lembretes", true, None::<&str>)?;
            let item_novo = MenuItem::with_id(
                app,
                "novo",
                "Amarrar novo laço (Ctrl+Alt+L)",
                true,
                None::<&str>,
            )?;
            let item_alternar = MenuItem::with_id(
                app,
                "alternar_modo",
                "Mostrar / Ocultar bolinha flutuante",
                true,
                None::<&str>,
            )?;
            let item_sair = MenuItem::with_id(app, "sair", "Sair", true, None::<&str>)?;
            let menu =
                Menu::with_items(app, &[&item_abrir, &item_novo, &item_alternar, &item_sair])?;

            let icone_bandeja = Image::new_owned(TRAY_ICON_RGBA.to_vec(), 32, 32);

            let _ = TrayIconBuilder::new()
                .icon(icone_bandeja)
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("Lembretes · Clique para abrir seus laços")
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = ev
                    {
                        mostrar_mural(tray.app_handle(), false, true);
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|janela, ev| {
            if janela.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = ev {
                    api.prevent_close();
                    let _ = janela.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            listar_lacos,
            listar_pastas,
            listar_tags_cadastro,
            salvar_tag_cadastro,
            renomear_tag_cadastro,
            apagar_tag_cadastro,
            criar_pasta,
            renomear_pasta,
            apagar_pasta,
            conta_sincronizada,
            vincular_conta,
            versao_externa_banco,
            registrar_notificacao_local,
            listar_para_sincronizar,
            aplicar_laco_remoto,
            listar_pastas_para_sincronizar,
            aplicar_pasta_remota,
            listar_tags_para_sincronizar,
            aplicar_tag_remota,
            aplicar_vinculo_remoto,
            ler_imagem_sincronizacao,
            criar_laco,
            atualizar_laco,
            desfazer_laco,
            reamarrar_laco,
            excluir_laco,
            salvar_imagem_base64,
            abrir_mural,
            obter_modo_atalho,
            definir_modo_atalho,
            mostrar_menu_widget,
            obter_aparencia_widget,
            definir_aparencia_widget,
            amostrar_cor_fundo_widget,
            abrir_config_barra_windows,
            verificar_atualizacao,
            instalar_atualizacao,
            obter_novidades_pos_atualizacao,
            confirmar_leitura_novidades,
            listar_tokens_mcp,
            criar_token_mcp,
            revogar_token_mcp,
            estado_servidor_mcp,
            definir_porta_mcp,
            previa_conexao_cliente_ia,
            conectar_cliente_ia
        ])
        .run(tauri::generate_context!())
        .expect("Erro ao iniciar o aplicativo Lembretes");
}
