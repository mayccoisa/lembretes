//! Cadastro das tags: guarda o ícone e as tags que ainda não estão em nenhum laço.
//! A chave (nome sem acento) chega pronta do contrato em TypeScript (chaveTag), para a regra
//! de igualdade ser uma só nas duas pontas. Apagar é soft delete (deleted_at).
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TagCadastrada {
    pub chave: String,
    pub nome: String,
    pub icone: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

const COLUNAS: &str = "chave, nome, icone, created_at, updated_at, deleted_at";

fn mapear(row: &rusqlite::Row<'_>) -> rusqlite::Result<TagCadastrada> {
    Ok(TagCadastrada {
        chave: row.get(0)?,
        nome: row.get(1)?,
        icone: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
        deleted_at: row.get(5)?,
    })
}

fn ler(conn: &Connection, chave: &str) -> Result<Option<TagCadastrada>, String> {
    conn.query_row(
        &format!("SELECT {COLUNAS} FROM tags_cadastro WHERE chave = ?1"),
        params![chave],
        mapear,
    )
    .optional()
    .map_err(|e| e.to_string())
}

fn exigir(chave: &str, nome: &str) -> Result<(), String> {
    if chave.trim().is_empty() || nome.trim().is_empty() {
        return Err("Escreva o nome da tag.".to_string());
    }
    Ok(())
}

pub fn listar_tags_cadastro(conn: &Connection) -> Result<Vec<TagCadastrada>, String> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {COLUNAS} FROM tags_cadastro WHERE deleted_at IS NULL ORDER BY nome"
        ))
        .map_err(|e| e.to_string())?;
    let linhas = stmt.query_map([], mapear).map_err(|e| e.to_string())?;
    linhas.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

/// Cria a tag ou troca o ícone dela. Tag apagada volta à vida com o nome novo.
pub fn salvar_tag_cadastro(
    conn: &Connection,
    chave: &str,
    nome: &str,
    icone: Option<&str>,
) -> Result<TagCadastrada, String> {
    exigir(chave, nome)?;
    let agora = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO tags_cadastro (chave, nome, icone, created_at, updated_at, deleted_at)
         VALUES (?1, ?2, ?3, ?4, ?4, NULL)
         ON CONFLICT(chave) DO UPDATE SET
            nome = CASE WHEN tags_cadastro.deleted_at IS NULL THEN tags_cadastro.nome ELSE excluded.nome END,
            created_at = CASE WHEN tags_cadastro.deleted_at IS NULL THEN tags_cadastro.created_at ELSE excluded.created_at END,
            icone = excluded.icone,
            updated_at = excluded.updated_at,
            deleted_at = NULL",
        params![chave, nome, icone, agora],
    )
    .map_err(|e| e.to_string())?;
    ler(conn, chave)?.ok_or_else(|| "Tag não encontrada depois de salvar.".to_string())
}

/// Renome no cadastro: o destino fica com o próprio ícone; sem ícone, herda o da origem.
pub fn renomear_tag_cadastro(
    conn: &Connection,
    de_chave: &str,
    para_chave: &str,
    para_nome: &str,
) -> Result<(), String> {
    exigir(para_chave, para_nome)?;
    let vivo = |tag: Option<TagCadastrada>| tag.filter(|t| t.deleted_at.is_none());
    let origem = vivo(ler(conn, de_chave)?);
    let destino = vivo(ler(conn, para_chave)?);
    let icone = destino
        .as_ref()
        .and_then(|t| t.icone.clone())
        .or_else(|| origem.as_ref().and_then(|t| t.icone.clone()));
    let agora = Utc::now().to_rfc3339();
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    if origem.is_some() && de_chave != para_chave {
        tx.execute(
            "UPDATE tags_cadastro SET deleted_at = ?2, updated_at = ?2 WHERE chave = ?1",
            params![de_chave, agora],
        )
        .map_err(|e| e.to_string())?;
    }
    let criado = destino
        .as_ref()
        .or(origem.as_ref())
        .map(|t| t.created_at.clone())
        .unwrap_or_else(|| agora.clone());
    tx.execute(
        "INSERT INTO tags_cadastro (chave, nome, icone, created_at, updated_at, deleted_at)
         VALUES (?1, ?2, ?3, ?4, ?5, NULL)
         ON CONFLICT(chave) DO UPDATE SET
            nome = excluded.nome, icone = excluded.icone, created_at = excluded.created_at,
            updated_at = excluded.updated_at, deleted_at = NULL",
        params![para_chave, para_nome, icone, criado, agora],
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())
}

pub fn apagar_tag_cadastro(conn: &Connection, chave: &str) -> Result<(), String> {
    let agora = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE tags_cadastro SET deleted_at = ?2, updated_at = ?2
         WHERE chave = ?1 AND deleted_at IS NULL",
        params![chave, agora],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

/// Todas as linhas do cadastro, inclusive as apagadas, para a sincronia com a conta.
pub(crate) fn listar_tags_com_apagadas(conn: &Connection) -> Result<Vec<TagCadastrada>, String> {
    let mut stmt = conn
        .prepare(&format!("SELECT {COLUNAS} FROM tags_cadastro ORDER BY chave"))
        .map_err(|e| e.to_string())?;
    let linhas = stmt.query_map([], mapear).map_err(|e| e.to_string())?;
    linhas.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

/// Data da última mudança da linha, viva ou apagada.
pub(crate) fn data_da_tag(conn: &Connection, chave: &str) -> Result<Option<String>, String> {
    Ok(ler(conn, chave)?.map(|tag| tag.updated_at))
}

/// Grava a linha como veio da conta. Quem decide se ela é mais nova é a sincronia.
pub(crate) fn gravar_tag_da_conta(conn: &Connection, tag: &TagCadastrada) -> Result<(), String> {
    conn.execute(
        "INSERT INTO tags_cadastro (chave, nome, icone, created_at, updated_at, deleted_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(chave) DO UPDATE SET
            nome = excluded.nome, icone = excluded.icone, created_at = excluded.created_at,
            updated_at = excluded.updated_at, deleted_at = excluded.deleted_at",
        params![tag.chave, tag.nome, tag.icone, tag.created_at, tag.updated_at, tag.deleted_at],
    )
    .map_err(|e| format!("Falha ao aplicar a tag da conta: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrar;

    fn abrir_banco_em_memoria_para_teste() -> Connection {
        let conn = Connection::open_in_memory().expect("abrir banco em memoria");
        migrar(&conn).expect("migrar schema");
        conn
    }

    fn resumo(conn: &Connection) -> Vec<(String, Option<String>)> {
        listar_tags_cadastro(conn)
            .expect("listar")
            .into_iter()
            .map(|t| (t.nome, t.icone))
            .collect()
    }

    #[test]
    fn migracao_008_cria_tabela_e_versao() {
        let conn = abrir_banco_em_memoria_para_teste();
        let versao: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .expect("versao");
        assert!(versao >= 8);
        assert!(listar_tags_cadastro(&conn).expect("listar").is_empty());
    }

    #[test]
    fn salva_tag_vazia_e_troca_icone() {
        let conn = abrir_banco_em_memoria_para_teste();
        salvar_tag_cadastro(&conn, "viagem", "viagem", None).expect("criar");
        salvar_tag_cadastro(&conn, "viagem", "viagem", Some("viagem")).expect("icone");
        assert_eq!(resumo(&conn), vec![("viagem".to_string(), Some("viagem".to_string()))]);
        assert!(salvar_tag_cadastro(&conn, " ", " ", None).is_err());
    }

    #[test]
    fn renomeia_com_fusao_do_icone() {
        let conn = abrir_banco_em_memoria_para_teste();
        salvar_tag_cadastro(&conn, "feira", "feira", Some("sacola")).expect("feira");
        salvar_tag_cadastro(&conn, "mercado", "mercado", Some("carrinho")).expect("mercado");
        renomear_tag_cadastro(&conn, "feira", "mercado", "mercado").expect("fundir");
        assert_eq!(resumo(&conn), vec![("mercado".to_string(), Some("carrinho".to_string()))]);

        salvar_tag_cadastro(&conn, "lar", "lar", Some("casa")).expect("lar");
        renomear_tag_cadastro(&conn, "lar", "casa", "casa").expect("renomear");
        let nomes = resumo(&conn);
        assert!(nomes.contains(&("casa".to_string(), Some("casa".to_string()))));
        assert!(!nomes.iter().any(|(nome, _)| nome == "lar"));
    }

    #[test]
    fn apaga_com_soft_delete_e_volta_ao_salvar() {
        let conn = abrir_banco_em_memoria_para_teste();
        salvar_tag_cadastro(&conn, "saude", "saúde", Some("coracao")).expect("criar");
        apagar_tag_cadastro(&conn, "saude").expect("apagar");
        assert!(resumo(&conn).is_empty());
        let apagada: Option<String> = conn
            .query_row("SELECT deleted_at FROM tags_cadastro WHERE chave = 'saude'", [], |row| row.get(0))
            .expect("linha continua");
        assert!(apagada.is_some());
        salvar_tag_cadastro(&conn, "saude", "saude", None).expect("voltar");
        assert_eq!(resumo(&conn), vec![("saude".to_string(), None)]);
    }
}
