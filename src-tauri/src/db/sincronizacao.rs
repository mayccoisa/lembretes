use super::{mapear_linha, Laco, Pasta, TagCadastrada};
use serde::Serialize;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;
use uuid::Uuid;

const CRIAR_VINCULO: &str = "CREATE TABLE IF NOT EXISTS sincronizacao_conta (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    uid TEXT NOT NULL
)";

pub fn conta_sincronizada(conn: &Connection) -> Result<Option<String>, String> {
    conn.execute(CRIAR_VINCULO, []).map_err(|e| e.to_string())?;
    conn.query_row(
        "SELECT uid FROM sincronizacao_conta WHERE id = 1",
        [],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

fn validar_conta(conn: &Connection, uid: &str) -> Result<(), String> {
    if conta_sincronizada(conn)?.as_deref() == Some(uid) {
        Ok(())
    } else {
        Err("Os lembretes deste computador precisam estar vinculados a esta conta.".into())
    }
}

fn vincular_conta(conn: &Connection, uid: &str) -> Result<(), String> {
    if uid.is_empty() || uid.len() > 128 || uid.contains('/') {
        return Err("Identificador da conta inválido.".into());
    }
    conn.execute(CRIAR_VINCULO, []).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT OR IGNORE INTO sincronizacao_conta (id, uid) VALUES (1, ?1)",
        [uid],
    )
    .map_err(|e| e.to_string())?;
    validar_conta(conn, uid)
}

pub fn vincular_conta_com_backup(conn: &Connection, uid: &str, pasta: &Path) -> Result<(), String> {
    if conta_sincronizada(conn)?.is_none() {
        let arquivo = pasta.join(format!(
            "lembretes-antes-de-sincronizar-{}.db",
            Uuid::new_v4()
        ));
        let caminho = arquivo.to_str().ok_or("Caminho do backup inválido")?;
        conn.execute("VACUUM main INTO ?1", [caminho])
            .map_err(|e| format!("Não foi possível proteger os lembretes existentes: {e}"))?;
        crate::mcp::tokens::apagar_tokens_da_copia(&arquivo)?;
    }
    vincular_conta(conn, uid)
}

pub fn listar_para_sincronizar(conn: &Connection, uid: &str) -> Result<Vec<Laco>, String> {
    validar_conta(conn, uid)?;
    let mut consulta = conn
        .prepare(
            "SELECT id, titulo, modo, texto, itens_json, cor_fita,
                imagem_url, imagem_nome, fixado, lembrar_em, notificado_em,
                recorrencia, intervalo_recorrencia, oculto_ate, chave_externa, canal_origem,
                estado, desfeito_em, created_at, updated_at, deleted_at, sync_version, ordem, tags_json, pasta_id
         FROM lacos",
        )
        .map_err(|e| e.to_string())?;
    let linhas = consulta
        .query_map([], mapear_linha)
        .map_err(|e| e.to_string())?;
    linhas
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

pub fn aplicar_laco_remoto(
    conn: &Connection,
    uid: &str,
    laco: Laco,
    versao_esperada: Option<i64>,
    data_esperada: Option<String>,
) -> Result<bool, String> {
    validar_conta(conn, uid)?;
    let itens_json = serde_json::to_string(&laco.itens).map_err(|e| e.to_string())?;
    let tags_json = serde_json::to_string(&laco.tags).map_err(|e| e.to_string())?;
    let alterados = conn.execute(
        "INSERT INTO lacos (
           id, titulo, modo, texto, itens_json, cor_fita, imagem_url, imagem_nome, fixado,
           lembrar_em, recorrencia, intervalo_recorrencia, oculto_ate, chave_externa, canal_origem,
           estado, desfeito_em, created_at, updated_at, deleted_at, sync_version, ordem, tags_json
         )
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15,
                ?16, ?17, ?18, ?19, ?20, ?21, ?24, ?25
         WHERE ?22 IS NULL OR EXISTS (
            SELECT 1 FROM lacos WHERE id = ?1 AND sync_version = ?22 AND updated_at = ?23
         )
         ON CONFLICT(id) DO UPDATE SET
            titulo = excluded.titulo, modo = excluded.modo, texto = excluded.texto,
            itens_json = excluded.itens_json, cor_fita = excluded.cor_fita,
            imagem_url = excluded.imagem_url, imagem_nome = excluded.imagem_nome,
            fixado = excluded.fixado, lembrar_em = excluded.lembrar_em,
            notificado_em = CASE WHEN lacos.lembrar_em IS excluded.lembrar_em
                            THEN lacos.notificado_em ELSE NULL END,
            recorrencia = excluded.recorrencia, intervalo_recorrencia = excluded.intervalo_recorrencia,
            oculto_ate = excluded.oculto_ate, chave_externa = excluded.chave_externa,
            canal_origem = excluded.canal_origem, estado = excluded.estado,
            desfeito_em = excluded.desfeito_em, created_at = excluded.created_at,
            updated_at = excluded.updated_at, deleted_at = excluded.deleted_at,
            sync_version = excluded.sync_version, ordem = excluded.ordem,
            tags_json = excluded.tags_json
         WHERE lacos.sync_version = ?22 AND lacos.updated_at = ?23",
        params![laco.id, laco.titulo, laco.modo, laco.texto, itens_json, laco.cor_fita,
            laco.imagem_url, laco.imagem_nome, laco.fixado, laco.lembrar_em, laco.recorrencia,
            laco.intervalo_recorrencia, laco.oculto_ate, laco.chave_externa, laco.canal_origem,
            laco.estado, laco.desfeito_em, laco.created_at, laco.updated_at, laco.deleted_at,
            laco.sync_version, versao_esperada, data_esperada, laco.ordem, tags_json],
    ).map_err(|e| e.to_string())?;
    Ok(alterados == 1)
}

/// Vínculo laço e pasta do PC, com a data própria (lacos.pasta_atualizada_em).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VinculoLocal {
    pub laco_id: String,
    pub pasta_id: Option<String>,
    pub atualizado_em: String,
}

/// Tudo de pasta que o ciclo compara com a conta: pastas inclusive apagadas e os vínculos datados.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PastasParaSincronizar {
    pub pastas: Vec<Pasta>,
    pub vinculos: Vec<VinculoLocal>,
}

/// Mais novo vence; empate fica com o que já está aplicado. Compara instantes, não texto,
/// porque o celular grava com milissegundos e `Z` e o PC grava com `+00:00`.
fn mais_novo(candidato: &str, atual: Option<&str>) -> bool {
    let Some(atual) = atual else { return true };
    match (
        chrono::DateTime::parse_from_rfc3339(candidato),
        chrono::DateTime::parse_from_rfc3339(atual),
    ) {
        (Ok(c), Ok(a)) => c > a,
        _ => false,
    }
}

pub fn listar_pastas_para_sincronizar(conn: &Connection, uid: &str) -> Result<PastasParaSincronizar, String> {
    validar_conta(conn, uid)?;
    let mut consulta = conn
        .prepare("SELECT id, nome, ordem, created_at, updated_at, deleted_at FROM pastas")
        .map_err(|e| e.to_string())?;
    let pastas = consulta
        .query_map([], |row| {
            Ok(Pasta {
                id: row.get(0)?,
                nome: row.get(1)?,
                ordem: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                deleted_at: row.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let mut consulta = conn
        .prepare(
            "SELECT id, pasta_id, pasta_atualizada_em FROM lacos
             WHERE pasta_atualizada_em IS NOT NULL",
        )
        .map_err(|e| e.to_string())?;
    let vinculos = consulta
        .query_map([], |row| {
            Ok(VinculoLocal { laco_id: row.get(0)?, pasta_id: row.get(1)?, atualizado_em: row.get(2)? })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(PastasParaSincronizar { pastas, vinculos })
}

/// Aplica a pasta da conta quando ela é mais nova que a local. Pasta apagada na conta devolve
/// os laços dela para Sem pasta, com a data da exclusão no vínculo, na mesma transação.
pub fn aplicar_pasta_remota(conn: &Connection, uid: &str, pasta: Pasta) -> Result<bool, String> {
    validar_conta(conn, uid)?;
    let nome = pasta.nome.split_whitespace().collect::<Vec<_>>().join(" ");
    if pasta.id.is_empty() || nome.is_empty() {
        return Err("Pasta remota inválida.".into());
    }
    let local: Option<String> = conn
        .query_row("SELECT updated_at FROM pastas WHERE id = ?1", [&pasta.id], |row| row.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    if !mais_novo(&pasta.updated_at, local.as_deref()) {
        return Ok(false);
    }
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "INSERT INTO pastas (id, nome, ordem, created_at, updated_at, deleted_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET
            nome = excluded.nome, ordem = excluded.ordem, created_at = excluded.created_at,
            updated_at = excluded.updated_at, deleted_at = excluded.deleted_at",
        params![pasta.id, nome, pasta.ordem, pasta.created_at, pasta.updated_at, pasta.deleted_at],
    )
    .map_err(|e| format!("Falha ao aplicar a pasta da conta: {e}"))?;
    if let Some(apagada_em) = &pasta.deleted_at {
        tx.execute(
            "UPDATE lacos SET pasta_id = NULL, pasta_atualizada_em = ?1 WHERE pasta_id = ?2",
            params![apagada_em, pasta.id],
        )
        .map_err(|e| format!("Falha ao devolver os lacos para Sem pasta: {e}"))?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(true)
}

/// Cadastro de tags do PC para a sincronia, inclusive as apagadas (soft delete).
pub fn listar_tags_para_sincronizar(conn: &Connection, uid: &str) -> Result<Vec<TagCadastrada>, String> {
    validar_conta(conn, uid)?;
    super::tags::listar_tags_com_apagadas(conn)
}

/// Aplica a tag da conta só quando ela é mais nova que a linha local; empate fica com a local.
pub fn aplicar_tag_remota(conn: &Connection, uid: &str, tag: TagCadastrada) -> Result<bool, String> {
    validar_conta(conn, uid)?;
    let nome = tag.nome.split_whitespace().collect::<Vec<_>>().join(" ");
    if tag.chave.trim().is_empty() || nome.is_empty() {
        return Err("Tag remota inválida.".into());
    }
    let local = super::tags::data_da_tag(conn, &tag.chave)?;
    if !mais_novo(&tag.updated_at, local.as_deref()) {
        return Ok(false);
    }
    super::tags::gravar_tag_da_conta(conn, &TagCadastrada { nome, ..tag })?;
    Ok(true)
}

/// Aplica o vínculo da conta quando ele é mais novo que a data do vínculo local. Pasta que
/// já está apagada no PC vira Sem pasta. Não mexe em updated_at nem em sync_version do laço.
pub fn aplicar_vinculo_remoto(
    conn: &Connection,
    uid: &str,
    laco_id: &str,
    pasta_id: Option<String>,
    atualizado_em: &str,
) -> Result<bool, String> {
    validar_conta(conn, uid)?;
    let local: Option<Option<String>> = conn
        .query_row("SELECT pasta_atualizada_em FROM lacos WHERE id = ?1", [laco_id], |row| row.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    let Some(local) = local else { return Ok(false) };
    if !mais_novo(atualizado_em, local.as_deref()) {
        return Ok(false);
    }
    let pasta_id = pasta_id.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let alterados = conn
        .execute(
            "UPDATE lacos SET
                pasta_id = CASE WHEN ?2 IS NULL
                    OR EXISTS (SELECT 1 FROM pastas WHERE id = ?2 AND deleted_at IS NOT NULL)
                    THEN NULL ELSE ?2 END,
                pasta_atualizada_em = ?3
             WHERE id = ?1",
            params![laco_id, pasta_id, atualizado_em],
        )
        .map_err(|e| format!("Falha ao aplicar o vinculo da conta: {e}"))?;
    Ok(alterados == 1)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{atualizar_laco, criar_laco, excluir_laco, migrar, registrar_notificacao_local, AtualizarLacoInput, NovoLacoInput};

    #[test]
    fn vincular_banco_antigo_preserva_dados_e_faz_backup_incluindo_wal() {
        let pasta = std::env::temp_dir().join(format!("lembretes-migracao-{}", Uuid::new_v4()));
        std::fs::create_dir(&pasta).unwrap();
        let original = pasta.join("local.db");
        let conn = crate::db::abrir_banco(&original).unwrap();
        let novo = serde_json::from_value::<NovoLacoInput>(serde_json::json!({
            "titulo": "Lembrete antes do login", "imagemUrl": "http://asset.localhost/print.png",
            "imagemNome": "print.png", "modo": "checklist",
            "itens": [{"id": "i", "texto": "Fazer backup", "concluido": true}]
        }))
        .unwrap();
        let laco = criar_laco(&conn, novo).unwrap();
        assert!(original.with_extension("db-wal").is_file());
        assert!(vincular_conta_com_backup(&conn, "dona", &pasta.join("inexistente")).is_err());
        assert_eq!(conta_sincronizada(&conn).unwrap(), None);
        vincular_conta_com_backup(&conn, "dona", &pasta).unwrap();
        vincular_conta_com_backup(&conn, "dona", &pasta).unwrap();
        let backups: Vec<_> = std::fs::read_dir(&pasta)
            .unwrap()
            .map(|item| item.unwrap().path())
            .filter(|arquivo| {
                arquivo
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .starts_with("lembretes-antes-de-sincronizar-")
            })
            .collect();
        assert_eq!(backups.len(), 1);
        let copia = Connection::open(&backups[0]).unwrap();
        let anteriores = crate::db::listar_lacos(&copia).unwrap();
        let vinculados = listar_para_sincronizar(&conn, "dona").unwrap();
        assert_eq!(
            serde_json::to_value(&anteriores).unwrap(),
            serde_json::to_value(&vinculados).unwrap()
        );
        assert_eq!(vinculados[0].id, laco.id);
        assert_eq!(vinculados[0].imagem_nome.as_deref(), Some("print.png"));
        assert!(vinculados[0].itens[0].concluido);
        drop(copia);
        drop(conn);
        std::fs::remove_file(&backups[0]).unwrap();
        std::fs::remove_file(original).unwrap();
        std::fs::remove_dir(pasta).unwrap();
    }

    #[test]
    fn preserva_exclusao_e_recusa_sobrescrita_concorrente_ou_por_outra_conta() {
        let conn = Connection::open_in_memory().unwrap();
        migrar(&conn).unwrap();
        let novo = serde_json::from_value::<NovoLacoInput>(serde_json::json!({"titulo": "Local"}))
            .unwrap();
        let local = criar_laco(&conn, novo).unwrap();
        assert!(listar_para_sincronizar(&conn, "dona").is_err());
        vincular_conta(&conn, "dona").unwrap();
        assert!(vincular_conta(&conn, "outra").is_err());
        let mut remoto = local.clone();
        remoto.titulo = "Remoto".into();
        remoto.sync_version += 1;
        assert!(!aplicar_laco_remoto(&conn, "dona", remoto.clone(), None, None).unwrap());
        assert!(aplicar_laco_remoto(
            &conn,
            "dona",
            remoto.clone(),
            Some(local.sync_version),
            Some(local.updated_at.clone())
        )
        .unwrap());
        excluir_laco(&conn, &local.id).unwrap();
        assert!(!aplicar_laco_remoto(
            &conn,
            "dona",
            remoto,
            Some(local.sync_version),
            Some(local.updated_at)
        )
        .unwrap());
        let linhas = listar_para_sincronizar(&conn, "dona").unwrap();
        assert_eq!(linhas[0].titulo, "Remoto");
        assert!(linhas[0].deleted_at.is_some());
        assert!(listar_para_sincronizar(&conn, "outra").is_err());
    }

    #[test]
    fn notificar_um_computador_nao_muda_a_versao_sincronizada() {
        let conn = Connection::open_in_memory().unwrap();
        migrar(&conn).unwrap();
        let horario = "2026-11-25T12:00:00Z";
        let novo = serde_json::from_value::<NovoLacoInput>(
            serde_json::json!({ "titulo": "Local", "lembrarEm": horario }),
        )
        .unwrap();
        let local = criar_laco(&conn, novo).unwrap();
        vincular_conta(&conn, "dona").unwrap();
        assert!(registrar_notificacao_local(&conn, &local.id, horario, horario).unwrap());
        assert!(!registrar_notificacao_local(&conn, &local.id, horario, horario).unwrap());
        let linhas = listar_para_sincronizar(&conn, "dona").unwrap();
        assert_eq!(linhas[0].notificado_em.as_deref(), Some(horario));
        assert_eq!(linhas[0].sync_version, local.sync_version);
        assert_eq!(linhas[0].updated_at, local.updated_at);
    }

    #[test]
    fn laco_da_entrada_volta_igual_e_fica_fora_do_que_e_ativo() {
        let conn = Connection::open_in_memory().unwrap();
        migrar(&conn).unwrap();
        let horario = "2026-11-25T12:00:00Z";
        let novo = serde_json::from_value::<NovoLacoInput>(serde_json::json!({
            "titulo": "Do celular", "lembrarEm": horario, "estado": "entrada",
            "canalOrigem": "android-compartilhar", "chaveExterna": "captura:abc:0"
        }))
        .unwrap();
        let local = criar_laco(&conn, novo).unwrap();
        assert_eq!(local.estado, "entrada");
        vincular_conta(&conn, "dona").unwrap();
        let mut remoto = local.clone();
        remoto.sync_version += 1;
        remoto.titulo = "Do celular revisado".into();
        assert!(aplicar_laco_remoto(&conn, "dona", remoto, Some(local.sync_version), Some(local.updated_at.clone())).unwrap());
        let linhas = listar_para_sincronizar(&conn, "dona").unwrap();
        assert_eq!(linhas[0].estado, "entrada");
        // Fora das consultas de ativo: não notifica.
        assert!(!registrar_notificacao_local(&conn, &local.id, horario, horario).unwrap());
        // Mesma chave externa atualiza em vez de duplicar.
        let repetido = serde_json::from_value::<NovoLacoInput>(serde_json::json!({
            "titulo": "Do celular", "estado": "entrada", "chaveExterna": "captura:abc:0"
        }))
        .unwrap();
        assert_eq!(criar_laco(&conn, repetido).unwrap().id, local.id);
        let mover = serde_json::from_value::<AtualizarLacoInput>(serde_json::json!({ "id": local.id, "estado": "ativo" })).unwrap();
        assert_eq!(atualizar_laco(&conn, mover).unwrap().estado, "ativo");
        let invalido = serde_json::from_value::<AtualizarLacoInput>(serde_json::json!({ "id": local.id, "estado": "entrada" })).unwrap();
        assert!(atualizar_laco(&conn, invalido).is_err());
    }

    fn pasta_remota(id: &str, nome: &str, atualizada: &str, apagada: Option<&str>) -> Pasta {
        Pasta {
            id: id.into(),
            nome: nome.into(),
            ordem: None,
            created_at: "2026-12-01T10:00:00.000Z".into(),
            updated_at: atualizada.into(),
            deleted_at: apagada.map(Into::into),
        }
    }

    fn data_do_vinculo(conn: &Connection, id: &str) -> Option<String> {
        conn.query_row("SELECT pasta_atualizada_em FROM lacos WHERE id = ?1", [id], |row| row.get(0))
            .unwrap()
    }

    #[test]
    fn migracao_007_data_do_vinculo_so_muda_com_a_pasta() {
        let conn = Connection::open_in_memory().unwrap();
        migrar(&conn).unwrap();
        let versao: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0)).unwrap();
        assert_eq!(versao, crate::db::VERSAO_ATUAL_DO_BANCO, "migracoes ate a atual aplicadas");
        let casa = crate::db::criar_pasta(&conn, "Casa").unwrap();
        let sem = criar_laco(&conn, serde_json::from_value(serde_json::json!({"titulo": "Sem"})).unwrap()).unwrap();
        assert_eq!(data_do_vinculo(&conn, &sem.id), None);
        let dentro = criar_laco(
            &conn,
            serde_json::from_value(serde_json::json!({"titulo": "Dentro", "pastaId": casa.id})).unwrap(),
        )
        .unwrap();
        let criado = data_do_vinculo(&conn, &dentro.id).unwrap();
        assert_eq!(criado, dentro.updated_at);
        conn.execute("UPDATE lacos SET pasta_atualizada_em = '2026-01-01T00:00:00Z' WHERE id = ?1", [&dentro.id])
            .unwrap();
        let editar = serde_json::from_value::<AtualizarLacoInput>(
            serde_json::json!({"id": dentro.id, "titulo": "Dentro editado"}),
        )
        .unwrap();
        atualizar_laco(&conn, editar).unwrap();
        assert_eq!(data_do_vinculo(&conn, &dentro.id).as_deref(), Some("2026-01-01T00:00:00Z"));
        let mover = serde_json::from_value::<AtualizarLacoInput>(
            serde_json::json!({"id": dentro.id, "pastaId": null}),
        )
        .unwrap();
        let movido = atualizar_laco(&conn, mover).unwrap();
        assert_eq!(data_do_vinculo(&conn, &dentro.id), Some(movido.updated_at));
        vincular_conta(&conn, "dona").unwrap();
        let lista = listar_pastas_para_sincronizar(&conn, "dona").unwrap();
        assert_eq!(lista.pastas.len(), 1);
        assert_eq!(lista.vinculos.len(), 1);
        assert_eq!(lista.vinculos[0].pasta_id, None);
        assert!(listar_pastas_para_sincronizar(&conn, "outra").is_err());
    }

    #[test]
    fn vinculo_da_conta_so_entra_quando_e_mais_novo() {
        let conn = Connection::open_in_memory().unwrap();
        migrar(&conn).unwrap();
        vincular_conta(&conn, "dona").unwrap();
        let casa = crate::db::criar_pasta(&conn, "Casa").unwrap();
        let laco = criar_laco(&conn, serde_json::from_value(serde_json::json!({"titulo": "L"})).unwrap()).unwrap();
        assert!(aplicar_vinculo_remoto(&conn, "dona", &laco.id, Some(casa.id.clone()), "2026-12-02T10:00:00.000Z").unwrap());
        // Mais velho perde; empate (mesmo instante em outro formato) fica com o aplicado.
        assert!(!aplicar_vinculo_remoto(&conn, "dona", &laco.id, None, "2026-12-01T10:00:00Z").unwrap());
        assert!(!aplicar_vinculo_remoto(&conn, "dona", &laco.id, None, "2026-12-02T10:00:00+00:00").unwrap());
        let depois = crate::db::listar_lacos(&conn).unwrap();
        assert_eq!(depois[0].pasta_id.as_deref(), Some(casa.id.as_str()));
        assert_eq!(depois[0].sync_version, laco.sync_version);
        assert_eq!(depois[0].updated_at, laco.updated_at);
        assert!(aplicar_vinculo_remoto(&conn, "dona", &laco.id, None, "2026-12-03T10:00:00Z").unwrap());
        assert_eq!(crate::db::listar_lacos(&conn).unwrap()[0].pasta_id, None);
        assert!(!aplicar_vinculo_remoto(&conn, "dona", "inexistente", None, "2026-12-03T10:00:00Z").unwrap());
        assert!(aplicar_vinculo_remoto(&conn, "outra", &laco.id, None, "2026-12-09T10:00:00Z").is_err());
    }

    #[test]
    fn pasta_apagada_na_conta_zera_os_lacos_e_mais_velha_e_ignorada() {
        let conn = Connection::open_in_memory().unwrap();
        migrar(&conn).unwrap();
        vincular_conta(&conn, "dona").unwrap();
        assert!(aplicar_pasta_remota(&conn, "dona", pasta_remota("p1", " Casa ", "2026-12-02T10:00:00.000Z", None)).unwrap());
        assert!(!aplicar_pasta_remota(&conn, "dona", pasta_remota("p1", "Velha", "2026-12-01T10:00:00.000Z", None)).unwrap());
        assert_eq!(crate::db::listar_pastas(&conn).unwrap()[0].nome, "Casa");
        let laco = criar_laco(
            &conn,
            serde_json::from_value(serde_json::json!({"titulo": "Dentro", "pastaId": "p1"})).unwrap(),
        )
        .unwrap();
        let apagada = "2026-12-03T10:00:00.000Z";
        assert!(aplicar_pasta_remota(&conn, "dona", pasta_remota("p1", "Casa", apagada, Some(apagada))).unwrap());
        assert!(crate::db::listar_pastas(&conn).unwrap().is_empty());
        let depois = crate::db::listar_lacos(&conn).unwrap();
        assert_eq!(depois[0].pasta_id, None);
        assert_eq!(depois[0].deleted_at, None);
        assert_eq!(data_do_vinculo(&conn, &laco.id).as_deref(), Some(apagada));
        // Vínculo que aponta para a pasta já apagada no PC vira Sem pasta.
        assert!(aplicar_vinculo_remoto(&conn, "dona", &laco.id, Some("p1".into()), "2026-12-04T10:00:00Z").unwrap());
        assert_eq!(crate::db::listar_lacos(&conn).unwrap()[0].pasta_id, None);
    }

    fn tag_remota(chave: &str, nome: &str, icone: Option<&str>, atualizada: &str, apagada: Option<&str>) -> TagCadastrada {
        TagCadastrada {
            chave: chave.into(),
            nome: nome.into(),
            icone: icone.map(String::from),
            created_at: "2026-12-01T10:00:00.000Z".into(),
            updated_at: atualizada.into(),
            deleted_at: apagada.map(String::from),
        }
    }

    #[test]
    fn tag_da_conta_so_entra_quando_e_mais_nova_e_a_lista_inclui_apagadas() {
        let conn = Connection::open_in_memory().unwrap();
        migrar(&conn).unwrap();
        vincular_conta(&conn, "dona").unwrap();
        let t2 = "2026-12-02T10:00:00.000Z";
        assert!(aplicar_tag_remota(&conn, "dona", tag_remota("saude", " saúde ", Some("coracao"), t2, None)).unwrap());
        // Empate e mais velha ficam com a linha local.
        assert!(!aplicar_tag_remota(&conn, "dona", tag_remota("saude", "saúde", None, t2, None)).unwrap());
        assert!(!aplicar_tag_remota(&conn, "dona", tag_remota("saude", "saúde", None, "2026-12-01T10:00:00.000Z", None)).unwrap());
        let vivas = crate::db::listar_tags_cadastro(&conn).unwrap();
        assert_eq!(vivas[0].nome, "saúde");
        assert_eq!(vivas[0].icone.as_deref(), Some("coracao"));
        let t3 = "2026-12-03T10:00:00.000Z";
        assert!(aplicar_tag_remota(&conn, "dona", tag_remota("saude", "saúde", Some("coracao"), t3, Some(t3))).unwrap());
        assert!(crate::db::listar_tags_cadastro(&conn).unwrap().is_empty());
        let todas = listar_tags_para_sincronizar(&conn, "dona").unwrap();
        assert_eq!(todas.len(), 1);
        assert_eq!(todas[0].deleted_at.as_deref(), Some(t3));
    }

    #[test]
    fn tag_da_conta_recusa_outra_conta_e_registro_vazio() {
        let conn = Connection::open_in_memory().unwrap();
        migrar(&conn).unwrap();
        vincular_conta(&conn, "dona").unwrap();
        let t = "2026-12-02T10:00:00.000Z";
        assert!(aplicar_tag_remota(&conn, "outra", tag_remota("casa", "casa", None, t, None)).is_err());
        assert!(listar_tags_para_sincronizar(&conn, "outra").is_err());
        assert!(aplicar_tag_remota(&conn, "dona", tag_remota("", "casa", None, t, None)).is_err());
        assert!(aplicar_tag_remota(&conn, "dona", tag_remota("casa", "  ", None, t, None)).is_err());
    }
}
