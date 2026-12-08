//! Tokens do MCP local (tabela mcp_tokens, migração 009).
//! O valor fica em claro no banco porque precisa ser copiável de novo (RN-07); nunca vai para
//! log nem para mensagem de erro, e a tabela fica fora da sincronização da conta (RN-19).
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::{DateTime, Duration, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use uuid::Uuid;

pub const PREFIXO_TOKEN: &str = "lmb_";
const BYTES_ALEATORIOS: usize = 32;
const TAMANHO_MAXIMO_NOME: usize = 40;
/// RN-08: último uso gravado no máximo uma vez por minuto por token.
const INTERVALO_MINIMO_USO_SEGUNDOS: i64 = 60;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TokenMcp {
    pub id: String,
    pub nome: String,
    pub token: String,
    pub criado_em: String,
    pub ultimo_uso_em: Option<String>,
}

fn mapear_token(row: &rusqlite::Row<'_>) -> rusqlite::Result<TokenMcp> {
    Ok(TokenMcp {
        id: row.get(0)?,
        nome: row.get(1)?,
        token: row.get(2)?,
        criado_em: row.get(3)?,
        ultimo_uso_em: row.get(4)?,
    })
}

/// `lmb_` seguido de 43 caracteres base64url de 32 bytes do gerador do sistema (256 bits).
pub fn gerar_valor_token() -> Result<String, String> {
    let mut bytes = [0u8; BYTES_ALEATORIOS];
    getrandom::fill(&mut bytes).map_err(|_| "Não foi possível gerar o token. Tente de novo.".to_string())?;
    Ok(format!("{PREFIXO_TOKEN}{}", URL_SAFE_NO_PAD.encode(bytes)))
}

/// Mesma regra do contrato em TypeScript (validarNomeToken): pontas aparadas e espaços juntos.
fn normalizar_nome(bruto: &str) -> Result<String, String> {
    let nome = bruto.split_whitespace().collect::<Vec<_>>().join(" ");
    if nome.is_empty() {
        return Err("Dê um nome para o token.".to_string());
    }
    if nome.chars().count() > TAMANHO_MAXIMO_NOME {
        return Err(format!("Use até {TAMANHO_MAXIMO_NOME} caracteres."));
    }
    Ok(nome)
}

/// Chave de comparação: sem diferença de caixa e sem acento (RN-06). O SQLite não normaliza
/// acento, por isso a comparação mora aqui e não num índice.
fn chave_nome(nome: &str) -> String {
    nome.to_lowercase()
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            outro => outro,
        })
        .collect()
}

/// Só os ativos, mais novo primeiro.
pub fn listar_tokens(conn: &Connection) -> Result<Vec<TokenMcp>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, nome, token, criado_em, ultimo_uso_em
             FROM mcp_tokens
             WHERE revogado_em IS NULL
             ORDER BY criado_em DESC, rowid DESC",
        )
        .map_err(|e| e.to_string())?;
    let linhas = stmt.query_map([], mapear_token).map_err(|e| e.to_string())?;
    linhas.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

pub fn criar_token(conn: &Connection, nome: &str) -> Result<TokenMcp, String> {
    let nome = normalizar_nome(nome)?;
    let chave = chave_nome(&nome);
    if listar_tokens(conn)?.iter().any(|ativo| chave_nome(&ativo.nome) == chave) {
        return Err("Já existe um token com esse nome.".to_string());
    }

    let id = Uuid::new_v4().to_string();
    let token = gerar_valor_token()?;
    let criado_em = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO mcp_tokens (id, nome, token, criado_em) VALUES (?1, ?2, ?3, ?4)",
        params![id, nome, token, criado_em],
    )
    // Erro do SQLite pode citar o valor; a mensagem fica genérica de propósito.
    .map_err(|_| "Não foi possível guardar o token. Tente de novo.".to_string())?;

    Ok(TokenMcp { id, nome, token, criado_em, ultimo_uso_em: None })
}

/// Grava revogado_em (não apaga): a ponte da fatia 5 distingue "revogado" de "desconhecido".
/// Token revogado não volta (RN-07).
pub fn revogar_token(conn: &Connection, id: &str) -> Result<(), String> {
    let alterados = conn
        .execute(
            "UPDATE mcp_tokens SET revogado_em = ?2 WHERE id = ?1 AND revogado_em IS NULL",
            params![id, Utc::now().to_rfc3339()],
        )
        .map_err(|e| e.to_string())?;
    if alterados == 0 {
        return Err("Este token já foi revogado ou não existe mais.".to_string());
    }
    Ok(())
}

pub const PORTA_PADRAO: u16 = 49872;

/// Id do token ativo com esse valor exato. Revogado ou desconhecido devolve `None`.
/// O erro nunca cita o valor recebido.
pub fn id_do_token_ativo(conn: &Connection, valor: &str) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT id FROM mcp_tokens WHERE token = ?1 AND revogado_em IS NULL",
        params![valor],
        |row| row.get(0),
    )
    .optional()
    .map_err(|_| "Falha ao conferir o token.".to_string())
}

pub fn ha_token_ativo(conn: &Connection) -> Result<bool, String> {
    conn.query_row("SELECT EXISTS (SELECT 1 FROM mcp_tokens WHERE revogado_em IS NULL)", [], |row| row.get(0))
        .map_err(|e| e.to_string())
}

/// Porta gravada em `mcp_config`; sem valor válido, a padrão 49872.
pub fn ler_porta(conn: &Connection) -> Result<u16, String> {
    let valor: Option<String> = conn
        .query_row("SELECT valor FROM mcp_config WHERE chave = 'porta'", [], |row| row.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    Ok(valor.and_then(|v| v.trim().parse::<u16>().ok()).filter(|p| *p >= 1024).unwrap_or(PORTA_PADRAO))
}

pub fn gravar_porta(conn: &Connection, porta: u16) -> Result<(), String> {
    if porta < 1024 {
        return Err("Escolha uma porta entre 1024 e 65535.".to_string());
    }
    conn.execute(
        "INSERT INTO mcp_config (chave, valor) VALUES ('porta', ?1)
         ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
        params![porta.to_string()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

/// Marca o último uso de um token ativo, no máximo uma vez por minuto (RN-08).
/// Devolve `true` quando gravou. Quem chama é o servidor HTTP, depois de validar o token.
pub fn marcar_uso(conn: &Connection, id: &str, agora: DateTime<Utc>) -> Result<bool, String> {
    let atual: Option<Option<String>> = conn
        .query_row(
            "SELECT ultimo_uso_em FROM mcp_tokens WHERE id = ?1 AND revogado_em IS NULL",
            params![id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let Some(ultimo) = atual else {
        return Ok(false);
    };
    let recente = ultimo
        .as_deref()
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|anterior| agora.signed_duration_since(anterior.with_timezone(&Utc)) < Duration::seconds(INTERVALO_MINIMO_USO_SEGUNDOS))
        .unwrap_or(false);
    if recente {
        return Ok(false);
    }
    conn.execute(
        "UPDATE mcp_tokens SET ultimo_uso_em = ?2 WHERE id = ?1 AND revogado_em IS NULL",
        params![id, agora.to_rfc3339()],
    )
    .map_err(|e| e.to_string())?;
    Ok(true)
}

/// Backup não leva token: depois de copiar o banco, apaga `mcp_tokens` na cópia, com
/// `secure_delete` para o valor não ficar nas páginas livres. Cópia de banco anterior à migração
/// 009 não tem a tabela e fica como está. Decisão em docs/plano-conectar-ia.md.
pub fn apagar_tokens_da_copia(caminho: &std::path::Path) -> Result<(), String> {
    let copia = Connection::open(caminho).map_err(|e| format!("Falha ao abrir a copia do backup: {e}"))?;
    let tem_tabela: bool = copia
        .query_row("SELECT COUNT(*) > 0 FROM sqlite_master WHERE type = 'table' AND name = 'mcp_tokens'", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if tem_tabela {
        copia
            .execute_batch("PRAGMA secure_delete = ON; DELETE FROM mcp_tokens;")
            .map_err(|e| format!("Falha ao tirar os tokens da copia do backup: {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrar;

    fn banco() -> Connection {
        let conn = Connection::open_in_memory().expect("abrir banco em memoria");
        migrar(&conn).expect("migrar schema");
        conn
    }

    fn versao(conn: &Connection) -> i64 {
        conn.query_row("PRAGMA user_version", [], |row| row.get(0)).expect("ler versao")
    }

    #[test]
    fn migracao_009_sobre_banco_na_versao_8_e_reaplicada() {
        let conn = banco();
        // Volta o banco ao estado da v0.14.0 (versão 8, com o cadastro de tags e sem as tabelas do MCP).
        conn.execute_batch(
            "DROP TABLE mcp_tokens; DROP TABLE mcp_config; PRAGMA user_version = 8;",
        )
        .expect("voltar para a versao 8");
        assert_eq!(versao(&conn), 8);

        migrar(&conn).expect("aplicar a 009");
        assert_eq!(versao(&conn), crate::db::VERSAO_ATUAL_DO_BANCO);
        criar_token(&conn, "Codex").expect("tabela de tokens existe");
        conn.execute("INSERT INTO mcp_config (chave, valor) VALUES ('porta', '49872')", [])
            .expect("tabela de config existe");

        migrar(&conn).expect("reaplicar sem erro");
        assert_eq!(versao(&conn), crate::db::VERSAO_ATUAL_DO_BANCO);
        assert_eq!(listar_tokens(&conn).expect("listar").len(), 1);
    }

    #[test]
    fn banco_de_desenvolvimento_com_tokens_na_008_ganha_as_tags_e_chega_na_009() {
        let conn = banco();
        criar_token(&conn, "Codex").expect("criar token");
        // Banco que rodou a primeira numeração do Conectar IA: versão 8 com os tokens e sem tags.
        conn.execute_batch("DROP TABLE tags_cadastro; PRAGMA user_version = 8;")
            .expect("simular a 008 antiga");

        migrar(&conn).expect("migrar");
        assert_eq!(versao(&conn), crate::db::VERSAO_ATUAL_DO_BANCO);
        assert_eq!(listar_tokens(&conn).expect("listar").len(), 1, "token preservado");
        let tags: i64 = conn
            .query_row("SELECT COUNT(chave) FROM tags_cadastro", [], |row| row.get(0))
            .expect("cadastro de tags existe");
        assert_eq!(tags, 0);
    }

    #[test]
    fn token_tem_prefixo_e_47_caracteres_e_nao_repete() {
        let a = gerar_valor_token().expect("gerar");
        let b = gerar_valor_token().expect("gerar");
        assert!(a.starts_with(PREFIXO_TOKEN));
        assert_eq!(a.chars().count(), 47);
        assert!(a[PREFIXO_TOKEN.len()..]
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'));
        assert_ne!(a, b);
    }

    #[test]
    fn nome_repetido_sem_caixa_e_sem_acento_falha() {
        let conn = banco();
        criar_token(&conn, "Codex").expect("primeiro");
        assert_eq!(criar_token(&conn, "codex").unwrap_err(), "Já existe um token com esse nome.");
        criar_token(&conn, "Integração").expect("com acento");
        assert_eq!(criar_token(&conn, "  INTEGRACAO ").unwrap_err(), "Já existe um token com esse nome.");
    }

    #[test]
    fn nome_vazio_e_longo_sao_recusados() {
        let conn = banco();
        assert_eq!(criar_token(&conn, "   ").unwrap_err(), "Dê um nome para o token.");
        assert_eq!(criar_token(&conn, &"a".repeat(41)).unwrap_err(), "Use até 40 caracteres.");
        let criado = criar_token(&conn, "  Claude   Desktop ").expect("normaliza espacos");
        assert_eq!(criado.nome, "Claude Desktop");
    }

    #[test]
    fn revogar_some_da_lista_libera_o_nome_e_nao_volta() {
        let conn = banco();
        let codex = criar_token(&conn, "Codex").expect("criar codex");
        let desktop = criar_token(&conn, "Claude Desktop").expect("criar desktop");
        assert_eq!(listar_tokens(&conn).expect("listar").len(), 2);

        revogar_token(&conn, &codex.id).expect("revogar");
        let ativos = listar_tokens(&conn).expect("listar");
        assert_eq!(ativos, vec![desktop]);
        assert!(revogar_token(&conn, &codex.id).is_err(), "revogar de novo falha");
        assert!(revogar_token(&conn, "id-inexistente").is_err());

        // O registro continua no banco com revogado_em, para distinguir revogado de desconhecido.
        let revogado_em: Option<String> = conn
            .query_row("SELECT revogado_em FROM mcp_tokens WHERE id = ?1", params![codex.id], |row| row.get(0))
            .expect("linha revogada existe");
        assert!(revogado_em.is_some());

        criar_token(&conn, "codex").expect("nome livre depois de revogar");
    }

    #[test]
    fn lista_mais_novo_primeiro() {
        let conn = banco();
        let primeiro = criar_token(&conn, "Primeiro").expect("criar");
        let segundo = criar_token(&conn, "Segundo").expect("criar");
        let ids: Vec<String> = listar_tokens(&conn).expect("listar").into_iter().map(|t| t.id).collect();
        assert_eq!(ids, vec![segundo.id, primeiro.id]);
    }

    #[test]
    fn ultimo_uso_grava_no_maximo_uma_vez_por_minuto() {
        let conn = banco();
        let token = criar_token(&conn, "Codex").expect("criar");
        assert!(token.ultimo_uso_em.is_none());

        let t0 = Utc::now();
        assert!(marcar_uso(&conn, &token.id, t0).expect("primeiro uso"));
        assert!(!marcar_uso(&conn, &token.id, t0 + Duration::seconds(30)).expect("dentro do minuto"));
        assert!(marcar_uso(&conn, &token.id, t0 + Duration::seconds(61)).expect("depois do minuto"));

        let lido = listar_tokens(&conn).expect("listar").remove(0);
        assert_eq!(lido.ultimo_uso_em, Some((t0 + Duration::seconds(61)).to_rfc3339()));

        revogar_token(&conn, &token.id).expect("revogar");
        assert!(!marcar_uso(&conn, &token.id, t0 + Duration::seconds(200)).expect("revogado nao marca"));
    }
}
