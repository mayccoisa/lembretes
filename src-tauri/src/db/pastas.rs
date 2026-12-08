//! Pastas: o LUGAR do laço. Cada laço fica em no máximo uma pasta (lacos.pasta_id);
//! apagar a pasta devolve os laços para Sem pasta e nunca apaga laço.
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const TAMANHO_MAXIMO_NOME: usize = 40;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pasta {
    pub id: String,
    pub nome: String,
    pub ordem: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

fn mapear_pasta(row: &rusqlite::Row<'_>) -> rusqlite::Result<Pasta> {
    Ok(Pasta {
        id: row.get(0)?,
        nome: row.get(1)?,
        ordem: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
        deleted_at: row.get(5)?,
    })
}

/// Mesma regra do contrato em TypeScript (normalizarNomePasta): pontas aparadas e espaços juntos.
fn normalizar_nome(bruto: &str) -> Result<String, String> {
    let nome = bruto.split_whitespace().collect::<Vec<_>>().join(" ");
    if nome.is_empty() {
        return Err("Dê um nome para a pasta.".to_string());
    }
    if nome.chars().count() > TAMANHO_MAXIMO_NOME {
        return Err(format!("Use até {TAMANHO_MAXIMO_NOME} caracteres."));
    }
    Ok(nome)
}

/// Defesa no banco contra nome repetido sem diferença de caixa. A comparação sem acento
/// acontece antes, no pastasService, para a mensagem ser a mesma nas duas fontes.
fn garantir_nome_livre(conn: &Connection, nome: &str, ignorar_id: Option<&str>) -> Result<(), String> {
    let repetido: Option<String> = conn
        .query_row(
            "SELECT id FROM pastas
             WHERE deleted_at IS NULL AND lower(nome) = lower(?1) AND id <> ?2
             LIMIT 1",
            params![nome, ignorar_id.unwrap_or("")],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if repetido.is_some() {
        return Err("Já existe uma pasta com esse nome.".to_string());
    }
    Ok(())
}

fn ler_pasta(conn: &Connection, id: &str) -> Result<Pasta, String> {
    conn.query_row(
        "SELECT id, nome, ordem, created_at, updated_at, deleted_at
         FROM pastas WHERE id = ?1 AND deleted_at IS NULL",
        params![id],
        mapear_pasta,
    )
    .map_err(|e| format!("Pasta nao encontrada ({id}): {e}"))
}

pub fn listar_pastas(conn: &Connection) -> Result<Vec<Pasta>, String> {
    let mut consulta = conn
        .prepare(
            "SELECT id, nome, ordem, created_at, updated_at, deleted_at
             FROM pastas
             WHERE deleted_at IS NULL
             ORDER BY ordem IS NULL, ordem ASC, lower(nome) ASC",
        )
        .map_err(|e| e.to_string())?;
    let linhas = consulta.query_map([], mapear_pasta).map_err(|e| e.to_string())?;
    let mut saida = Vec::new();
    for linha in linhas {
        saida.push(linha.map_err(|e| e.to_string())?);
    }
    Ok(saida)
}

pub fn criar_pasta(conn: &Connection, nome: &str) -> Result<Pasta, String> {
    let nome = normalizar_nome(nome)?;
    garantir_nome_livre(conn, &nome, None)?;
    let id = Uuid::new_v4().to_string();
    let agora = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO pastas (id, nome, ordem, created_at, updated_at, deleted_at)
         VALUES (?1, ?2, NULL, ?3, ?3, NULL)",
        params![id, nome, agora],
    )
    .map_err(|e| format!("Falha ao criar pasta: {e}"))?;
    ler_pasta(conn, &id)
}

pub fn renomear_pasta(conn: &Connection, id: &str, nome: &str) -> Result<Pasta, String> {
    let nome = normalizar_nome(nome)?;
    ler_pasta(conn, id)?;
    garantir_nome_livre(conn, &nome, Some(id))?;
    let agora = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE pastas SET nome = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
        params![nome, agora, id],
    )
    .map_err(|e| format!("Falha ao renomear pasta: {e}"))?;
    ler_pasta(conn, id)
}

/// Marca a pasta como apagada e devolve os laços dela para Sem pasta, na mesma transação.
pub fn apagar_pasta(conn: &Connection, id: &str) -> Result<(), String> {
    let agora = Utc::now().to_rfc3339();
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "UPDATE pastas SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
        params![agora, id],
    )
    .map_err(|e| format!("Falha ao apagar pasta: {e}"))?;
    tx.execute(
        "UPDATE lacos SET pasta_id = NULL, pasta_atualizada_em = ?1, updated_at = ?1,
             sync_version = sync_version + 1
         WHERE pasta_id = ?2",
        params![agora, id],
    )
    .map_err(|e| format!("Falha ao devolver os lacos para Sem pasta: {e}"))?;
    tx.commit().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{criar_laco, listar_lacos, migrar, NovoLacoInput};

    fn abrir_banco_em_memoria_para_teste() -> Connection {
        let conn = Connection::open_in_memory().expect("abrir banco em memoria");
        migrar(&conn).expect("migrar schema");
        conn
    }

    fn novo_laco(texto: &str, pasta_id: Option<String>) -> NovoLacoInput {
        serde_json::from_value(serde_json::json!({ "texto": texto, "pastaId": pasta_id }))
            .expect("input de teste")
    }

    #[test]
    fn migracao_cria_pastas_e_coluna_no_laco() {
        let conn = abrir_banco_em_memoria_para_teste();
        let versao: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0)).unwrap();
        assert_eq!(versao, crate::db::VERSAO_ATUAL_DO_BANCO, "migracoes ate a atual aplicadas");
        let colunas: i64 = conn
            .query_row(
                "SELECT COUNT(name) FROM pragma_table_info('lacos') WHERE name = 'pasta_id'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(colunas, 1);
    }

    #[test]
    fn nome_vazio_e_repetido_sao_recusados() {
        let conn = abrir_banco_em_memoria_para_teste();
        criar_pasta(&conn, "  Casa  ").unwrap();
        assert!(criar_pasta(&conn, "   ").is_err());
        assert!(criar_pasta(&conn, "CASA").is_err());
        let mercado = criar_pasta(&conn, "Mercado").unwrap();
        assert!(renomear_pasta(&conn, &mercado.id, "casa").is_err());
        assert_eq!(renomear_pasta(&conn, &mercado.id, "MERCADO").unwrap().nome, "MERCADO");
    }

    #[test]
    fn apagar_devolve_lacos_para_sem_pasta() {
        let conn = abrir_banco_em_memoria_para_teste();
        let casa = criar_pasta(&conn, "Casa").unwrap();
        let outra = criar_pasta(&conn, "Outra").unwrap();
        let dentro = criar_laco(&conn, novo_laco("Pagar luz", Some(casa.id.clone()))).unwrap();
        let fora = criar_laco(&conn, novo_laco("Ligar", Some(outra.id.clone()))).unwrap();
        assert_eq!(dentro.pasta_id.as_deref(), Some(casa.id.as_str()));

        apagar_pasta(&conn, &casa.id).unwrap();

        let pastas = listar_pastas(&conn).unwrap();
        assert_eq!(pastas.len(), 1);
        let lacos = listar_lacos(&conn).unwrap();
        assert_eq!(lacos.len(), 2);
        let dentro_depois = lacos.iter().find(|l| l.id == dentro.id).unwrap();
        assert_eq!(dentro_depois.pasta_id, None);
        assert!(dentro_depois.sync_version > dentro.sync_version);
        let fora_depois = lacos.iter().find(|l| l.id == fora.id).unwrap();
        assert_eq!(fora_depois.pasta_id.as_deref(), Some(outra.id.as_str()));
    }
}
