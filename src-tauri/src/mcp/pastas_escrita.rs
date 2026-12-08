//! Escritas de pasta do MCP (fatia 3b, parte 2): porte de `mcpCriarPasta`, `mcpRenomearPasta`,
//! `mcpApagarPasta` e `mcpMoverLacoParaPasta` de `mcp/banco.ts`, com `erroNomePasta` e a
//! `validarNomePasta` de `src/contracts/pastas.ts`. O Node manda: mesmo SQL, mesmas mensagens e o
//! "agora" injetado no formato do `toISOString`. As funções de `db/pastas.rs` não servem aqui:
//! usam o relógio do sistema e o formato do app.
use super::escritas::{self, iso};
use super::ferramentas::{listar_pastas, PastaMcp};
use super::lacos::{self, chave_nome_pasta, LacoMcp, PastaDoLaco};
use crate::db::Pasta;
use chrono::{DateTime, Utc};
use rusqlite::{params, Connection};
use serde::Serialize;
use serde_json::{Map, Value};

const TAMANHO_MAXIMO_NOME_PASTA: usize = 40;
const ERRO_VAZIO: &str = "Dê um nome para a pasta.";
const ERRO_LONGO: &str = "Use até 40 caracteres.";
const ERRO_REPETIDO: &str = "Já existe uma pasta com esse nome.";

fn texto(args: &Map<String, Value>, chave: &str) -> String {
    args.get(chave).and_then(Value::as_str).unwrap_or_default().to_string()
}

/// `validarNomePasta` seguida de `erroNomePasta`: devolve o nome normalizado ou a mensagem do Node.
fn validar_nome(vivas: &[Pasta], bruto: &str, ignorar_id: Option<&str>) -> Result<String, String> {
    let unido = bruto.split_whitespace().collect::<Vec<_>>().join(" ");
    // Conta em unidades UTF-16, como o length do JS no servidor Node.
    if unido.encode_utf16().count() > TAMANHO_MAXIMO_NOME_PASTA {
        return Err(ERRO_LONGO.into());
    }
    let nome = unido.trim().to_string();
    if nome.is_empty() {
        return Err(ERRO_VAZIO.into());
    }
    let chave = chave_nome_pasta(&nome);
    if let Some(dona) = vivas.iter().find(|p| Some(p.id.as_str()) != ignorar_id && chave_nome_pasta(&p.nome) == chave) {
        return Err(format!(
            "{ERRO_REPETIDO} A pasta \"{}\" (id {}) ja usa esse nome (caixa e acento nao diferenciam). Use essa pasta ou escolha outro nome.",
            dona.nome, dona.id
        ));
    }
    Ok(nome)
}

fn ativos_da_pasta(conn: &Connection, id: &str) -> Result<u32, String> {
    Ok(listar_pastas(conn)?.pastas.iter().find(|p| p.id == id).map(|p| p.lacos_ativos).unwrap_or(0))
}

pub fn criar_pasta(conn: &Connection, args: &Map<String, Value>, agora: DateTime<Utc>) -> Result<PastaMcp, String> {
    let vivas = lacos::pastas_vivas(conn)?;
    let nome = validar_nome(&vivas, &texto(args, "nome"), None)?;
    let id = uuid::Uuid::new_v4().to_string();
    let agora = iso(agora);
    conn.execute(
        "INSERT INTO pastas (id, nome, ordem, created_at, updated_at, deleted_at) VALUES (?1, ?2, NULL, ?3, ?3, NULL)",
        params![id, nome, agora],
    )
    .map_err(|e| e.to_string())?;
    Ok(PastaMcp { id, nome, ordem: None, lacos_ativos: 0, created_at: agora.clone(), updated_at: agora })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PastaRenomeada {
    pub id: String,
    pub nome: String,
    pub ordem: Option<String>,
    pub lacos_ativos: u32,
    pub created_at: String,
    pub updated_at: String,
    /// Por último, na ordem de chaves do Node.
    pub nome_anterior: String,
}

pub fn renomear_pasta(conn: &Connection, args: &Map<String, Value>, agora: DateTime<Utc>) -> Result<PastaRenomeada, String> {
    let alvo = lacos::resolver_pasta(conn, &texto(args, "pasta"))?;
    let vivas = lacos::pastas_vivas(conn)?;
    let pasta = vivas.iter().find(|p| p.id == alvo.id).cloned().ok_or_else(|| format!("A pasta \"{}\" nao existe.", alvo.nome))?;
    let nome = validar_nome(&vivas, &texto(args, "novoNome"), Some(&pasta.id))?;
    let agora = iso(agora);
    conn.execute(
        "UPDATE pastas SET nome = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
        params![nome, agora, pasta.id],
    )
    .map_err(|e| e.to_string())?;
    let lacos_ativos = ativos_da_pasta(conn, &pasta.id)?;
    Ok(PastaRenomeada {
        id: pasta.id,
        nome,
        ordem: pasta.ordem,
        lacos_ativos,
        created_at: pasta.created_at,
        updated_at: agora,
        nome_anterior: pasta.nome,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PastaApagada {
    pub pasta_apagada: PastaDoLaco,
    pub lacos_devolvidos_para_sem_pasta: u32,
}

/// Marca a pasta como apagada e devolve os laços dela para Sem pasta na mesma transação. Nunca apaga laço.
pub fn apagar_pasta(conn: &Connection, args: &Map<String, Value>, agora: DateTime<Utc>) -> Result<PastaApagada, String> {
    let pasta = lacos::resolver_pasta(conn, &texto(args, "pasta"))?;
    let agora = iso(agora);
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let vivos: u32 = tx
        .query_row("SELECT COUNT(*) FROM lacos WHERE pasta_id = ?1 AND deleted_at IS NULL", params![pasta.id], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    tx.execute(
        "UPDATE pastas SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
        params![agora, pasta.id],
    )
    .map_err(|e| e.to_string())?;
    tx.execute(
        "UPDATE lacos SET pasta_id = NULL, updated_at = ?1, sync_version = sync_version + 1, pasta_atualizada_em = ?1 WHERE pasta_id = ?2",
        params![agora, pasta.id],
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(PastaApagada { pasta_apagada: pasta, lacos_devolvidos_para_sem_pasta: vivos })
}

#[derive(Serialize)]
pub struct LacoMovido {
    pub mudou: bool,
    pub laco: LacoMcp,
}

/// `pasta` null tira o laço da pasta (Sem pasta).
pub fn mover_laco_para_pasta(conn: &Connection, args: &Map<String, Value>, agora: DateTime<Utc>) -> Result<LacoMovido, String> {
    let laco_id = escritas::id_de(args);
    let pasta_id = match args.get("pasta").and_then(Value::as_str) {
        Some(referencia) => Some(lacos::resolver_pasta(conn, referencia)?.id),
        None => None,
    };
    let mudou = escritas::gravar_pasta_do_laco(conn, &laco_id, pasta_id.as_deref(), &iso(agora))?;
    let laco = escritas::ler_por_id(conn, &laco_id)?;
    Ok(LacoMovido { mudou, laco })
}
