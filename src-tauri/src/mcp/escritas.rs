//! Escritas de laço do MCP (fatia 3b, parte 1): porte de `mcpCriarOuAtualizarLaco`,
//! `mcpAtualizarLaco`, `mcpDesfazerLaco`, `mcpReamarrarLaco` e `mcpExcluirLaco` de `mcp/banco.ts`.
//! O Node manda: mesmo SQL, mesmas mensagens e o "agora" injetado no formato do `toISOString`.
//! As funções de `db.rs` não servem aqui: usam `Utc::now()`, gravam `to_rfc3339` (sem o Z) e
//! divergem do Node no anti-duplicata, na cor padrão e no cálculo do próximo ciclo.
//! Histórico e exclusão lógica ficam com os triggers do banco.
use super::lacos::{self, normalizar_lista_tags, LacoMcp};
use crate::db::ItemChecklist;
use chrono::{DateTime, Datelike, Duration, NaiveDate, NaiveDateTime, NaiveTime, SecondsFormat, Timelike, Utc, Weekday};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::{Map, Value};

/// `Date.prototype.toISOString`: UTC, milissegundos e Z.
pub fn iso(dt: DateTime<Utc>) -> String {
    dt.to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// `lerPorId`: laço vivo com a pasta anexada.
pub fn ler_por_id(conn: &Connection, id: &str) -> Result<LacoMcp, String> {
    lacos::ler_um(conn, id)
}

fn texto(args: &Map<String, Value>, chave: &str) -> Option<String> {
    args.get(chave).and_then(Value::as_str).map(String::from)
}

/// Campo `nullable().optional()`: `None` omitido, `Some(None)` null.
fn anulavel(args: &Map<String, Value>, chave: &str) -> Option<Option<String>> {
    args.get(chave).map(|v| v.as_str().map(String::from))
}

fn lista(args: &Map<String, Value>, chave: &str) -> Option<Vec<String>> {
    args.get(chave)
        .and_then(Value::as_array)
        .map(|l| l.iter().filter_map(|v| v.as_str().map(String::from)).collect())
}

/// `Math.max(1, Math.floor(n))`.
fn intervalo(args: &Map<String, Value>) -> Option<i64> {
    args.get("intervaloRecorrencia").and_then(Value::as_f64).map(|n| (n.floor() as i64).max(1))
}

fn json_de<T: Serialize>(valor: &T) -> Result<String, String> {
    serde_json::to_string(valor).map_err(|e| e.to_string())
}

// Ordem manual: porte de `gerarChaveEntre` (src/contracts/ordem.ts), base 62.
const DIGITOS: &[u8] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

fn indice(c: Option<&u8>) -> i64 {
    c.and_then(|c| DIGITOS.iter().position(|d| d == c)).map_or(-1, |p| p as i64)
}

fn chave_ordem_valida(chave: &str) -> bool {
    !chave.is_empty() && !chave.ends_with('0') && chave.bytes().all(|c| DIGITOS.contains(&c))
}

fn ponto_medio(a: &[u8], b: Option<&[u8]>) -> Vec<u8> {
    if let Some(b) = b {
        let mut n = 0;
        while n < b.len() && *a.get(n).unwrap_or(&DIGITOS[0]) == b[n] {
            n += 1;
        }
        if n > 0 {
            let mut saida = b[..n].to_vec();
            saida.extend(ponto_medio(a.get(n..).unwrap_or(&[]), Some(&b[n..])));
            return saida;
        }
    }
    let digito_a = if a.is_empty() { 0 } else { indice(a.first()) };
    let digito_b = match b {
        Some(b) => indice(b.first()),
        None => DIGITOS.len() as i64,
    };
    if digito_b - digito_a > 1 {
        return vec![DIGITOS[((digito_a + digito_b + 1) / 2) as usize]];
    }
    if let Some(b) = b.filter(|b| b.len() > 1) {
        return b[..1].to_vec();
    }
    let mut saida = vec![DIGITOS[digito_a.max(0) as usize]];
    saida.extend(ponto_medio(a.get(1..).unwrap_or(&[]), None));
    saida
}

/// `gerarChaveEntre(null, depois)`: chave antes da primeira.
fn chave_antes_de(depois: Option<&str>) -> Result<String, String> {
    if let Some(d) = depois {
        if !chave_ordem_valida(d) {
            return Err(format!("Chave de ordem inválida: {d}"));
        }
    }
    String::from_utf8(ponto_medio(&[], depois.map(str::as_bytes))).map_err(|e| e.to_string())
}

/// `chaveTopoDoGrupoMcp`: cartão criado pelo MCP entra no topo do seu grupo.
fn chave_topo_do_grupo(conn: &Connection, fixado: bool) -> Result<String, String> {
    let primeira: Option<String> = conn
        .query_row(
            "SELECT ordem FROM lacos
             WHERE deleted_at IS NULL AND estado = 'ativo' AND fixado = ?1 AND ordem IS NOT NULL
             ORDER BY ordem ASC LIMIT 1",
            params![fixado as i64],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    chave_antes_de(primeira.as_deref())
}

/// `gravarPastaDoLaco`: troca a pasta do laço e sobe updated_at, sync_version e
/// pasta_atualizada_em. Devolve false quando o laço já estava nessa pasta (pasta apagada conta
/// como Sem pasta). A coluna pasta_atualizada_em sempre existe no banco do app (migração).
pub fn gravar_pasta_do_laco(conn: &Connection, laco_id: &str, pasta_id: Option<&str>, agora: &str) -> Result<bool, String> {
    let atual: Option<Option<String>> = conn
        .query_row("SELECT pasta_id FROM lacos WHERE id = ?1 AND deleted_at IS NULL", params![laco_id], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    let Some(atual) = atual else {
        return Err(format!("Laco nao encontrado: {laco_id}. Use listar_lacos para conferir o id."));
    };
    let vivas = lacos::pastas_vivas(conn)?;
    let efetiva = atual.filter(|id| vivas.iter().any(|p| &p.id == id));
    if efetiva.as_deref() == pasta_id {
        return Ok(false);
    }
    conn.execute(
        "UPDATE lacos SET pasta_id = ?1, updated_at = ?2, sync_version = sync_version + 1, pasta_atualizada_em = ?2
         WHERE id = ?3 AND deleted_at IS NULL",
        params![pasta_id, agora, laco_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(true)
}

/// Campos do `AtualizarLacoInput` que o MCP usa. `None` mantém o valor atual.
#[derive(Default)]
struct Mudancas {
    titulo: Option<String>,
    modo: Option<String>,
    texto: Option<String>,
    itens: Option<Vec<ItemChecklist>>,
    cor_fita: Option<String>,
    fixado: Option<bool>,
    lembrar_em: Option<Option<String>>,
    recorrencia: Option<Option<String>>,
    intervalo: Option<i64>,
    oculto_ate: Option<Option<String>>,
    chave_externa: Option<Option<String>>,
    canal_origem: Option<Option<String>>,
    tags: Option<Vec<String>>,
}

/// `mcpAtualizarLaco`.
fn aplicar_mudancas(conn: &Connection, id: &str, m: Mudancas, agora: &str) -> Result<LacoMcp, String> {
    let atual = ler_por_id(conn, id)?;
    let mudou_lembrar = m.lembrar_em.as_ref().is_some_and(|novo| *novo != atual.lembrar_em);
    let novo_lembrar = m.lembrar_em.unwrap_or(atual.lembrar_em);
    let notificado = if mudou_lembrar { None } else { atual.notificado_em };
    let tags = m.tags.map(normalizar_lista_tags).unwrap_or(atual.tags);
    conn.execute(
        "UPDATE lacos SET
           titulo = ?1, modo = ?2, texto = ?3, itens_json = ?4, cor_fita = ?5, fixado = ?6,
           lembrar_em = ?7, notificado_em = ?8, recorrencia = ?9, intervalo_recorrencia = ?10,
           oculto_ate = ?11, chave_externa = ?12, canal_origem = ?13, updated_at = ?14,
           sync_version = sync_version + 1, ordem = ?15, tags_json = ?16
         WHERE id = ?17 AND deleted_at IS NULL",
        params![
            m.titulo.map(|t| t.trim().to_string()).unwrap_or(atual.titulo),
            m.modo.unwrap_or(atual.modo),
            m.texto.unwrap_or(atual.texto),
            json_de(&m.itens.unwrap_or(atual.itens))?,
            m.cor_fita.unwrap_or(atual.cor_fita),
            m.fixado.unwrap_or(atual.fixado) as i64,
            novo_lembrar,
            notificado,
            m.recorrencia.unwrap_or(atual.recorrencia),
            m.intervalo.unwrap_or(atual.intervalo_recorrencia),
            m.oculto_ate.unwrap_or(atual.oculto_ate),
            m.chave_externa.unwrap_or(atual.chave_externa),
            m.canal_origem.unwrap_or(atual.canal_origem),
            agora,
            atual.ordem,
            json_de(&tags)?,
            id,
        ],
    )
    .map_err(|e| e.to_string())?;
    ler_por_id(conn, id)
}

#[derive(Serialize)]
pub struct CriadoOuAtualizado {
    pub acao: &'static str,
    pub laco: LacoMcp,
}

/// `criar_ou_atualizar_laco`: a montagem do `servidor.ts` mais `mcpCriarOuAtualizarLaco`.
/// A escrita composta (pasta e mudanças, ou insert e leitura) roda numa transação: erro no meio
/// desfaz tudo.
pub fn criar_ou_atualizar_laco(conn: &Connection, args: &Map<String, Value>, agora: DateTime<Utc>) -> Result<CriadoOuAtualizado, String> {
    let tx = conn.unchecked_transaction().map_err(|e| format!("Falha ao abrir a transacao: {e}"))?;
    let feito = criar_ou_atualizar_em(&tx, args, agora)?;
    tx.commit().map_err(|e| format!("Falha ao gravar o laco: {e}"))?;
    Ok(feito)
}

fn criar_ou_atualizar_em(conn: &Connection, args: &Map<String, Value>, agora: DateTime<Utc>) -> Result<CriadoOuAtualizado, String> {
    let agora_iso = iso(agora);
    let titulo = texto(args, "titulo");
    let texto_livre = texto(args, "texto");
    let itens: Option<Vec<ItemChecklist>> = lista(args, "itensChecklist").map(|l| {
        l.into_iter()
            .enumerate()
            .map(|(idx, t)| ItemChecklist { id: format!("chk-{}-{idx}", agora.timestamp_millis()), texto: t, concluido: false })
            .collect()
    });
    let tem_conteudo = titulo.as_deref().is_some_and(|t| !t.trim().is_empty())
        || texto_livre.as_deref().is_some_and(|t| !t.trim().is_empty())
        || itens.as_ref().is_some_and(|l| l.iter().any(|i| !i.texto.trim().is_empty()));
    if !tem_conteudo {
        return Err("Informe ao menos titulo, texto ou itens para criar o laco.".into());
    }

    let modo = texto(args, "modo").unwrap_or_else(|| "texto".into());
    let cor_fita = texto(args, "corFita").unwrap_or_else(|| "ambar".into());
    let fixado = args.get("fixado").and_then(Value::as_bool).unwrap_or(false);
    let intervalo = intervalo(args).unwrap_or(1);
    let lembrar_em = texto(args, "lembrarEm");
    let recorrencia = texto(args, "recorrencia");
    let canal_origem = texto(args, "canalOrigem");
    let tags = lista(args, "tags");
    let pasta_ref = anulavel(args, "pasta");
    let pasta_id = match &pasta_ref {
        Some(Some(r)) => Some(lacos::resolver_pasta(conn, r)?.id),
        _ => None,
    };
    let chave = texto(args, "chaveExterna").map(|c| c.trim().to_string()).filter(|c| !c.is_empty());

    if let Some(chave) = &chave {
        let existente: Option<String> = conn
            .query_row(
                "SELECT id FROM lacos WHERE chave_externa = ?1 AND estado = 'ativo' AND deleted_at IS NULL LIMIT 1",
                params![chave],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some(id) = existente {
            if pasta_ref.is_some() {
                gravar_pasta_do_laco(conn, &id, pasta_id.as_deref(), &agora_iso)?;
            }
            // Igual ao Node: lembrarEm, recorrencia e canalOrigem omitidos chegam como null e limpam.
            let laco = aplicar_mudancas(
                conn,
                &id,
                Mudancas {
                    titulo,
                    modo: Some(modo),
                    texto: texto_livre,
                    itens,
                    cor_fita: Some(cor_fita),
                    fixado: Some(fixado),
                    lembrar_em: Some(lembrar_em),
                    recorrencia: Some(recorrencia),
                    intervalo: Some(intervalo),
                    oculto_ate: None,
                    chave_externa: Some(Some(chave.clone())),
                    canal_origem: Some(canal_origem),
                    tags,
                },
                &agora_iso,
            )?;
            return Ok(CriadoOuAtualizado { acao: "atualizado", laco });
        }
    }

    let id = uuid::Uuid::new_v4().to_string();
    let itens_filtrados: Vec<ItemChecklist> = itens.unwrap_or_default().into_iter().filter(|i| !i.texto.trim().is_empty()).collect();
    let canal = canal_origem.map(|c| c.trim().to_string()).filter(|c| !c.is_empty());
    let ordem = chave_topo_do_grupo(conn, fixado)?;
    let pasta_atualizada_em = pasta_id.as_ref().map(|_| agora_iso.clone());
    conn.execute(
        "INSERT INTO lacos (
           id, titulo, modo, texto, itens_json, cor_fita,
           imagem_url, imagem_nome, fixado, lembrar_em, notificado_em,
           recorrencia, intervalo_recorrencia, oculto_ate, chave_externa, canal_origem,
           estado, desfeito_em, created_at, updated_at, deleted_at, sync_version, ordem, tags_json,
           pasta_id, pasta_atualizada_em
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, NULL, ?7, ?8, NULL, ?9, ?10, NULL, ?11, ?12,
                   'ativo', NULL, ?13, ?13, NULL, 1, ?14, ?15, ?16, ?17)",
        params![
            id,
            titulo.unwrap_or_default().trim(),
            modo,
            texto_livre.unwrap_or_default(),
            json_de(&itens_filtrados)?,
            cor_fita,
            fixado as i64,
            lembrar_em,
            recorrencia,
            intervalo,
            chave,
            canal,
            agora_iso,
            ordem,
            json_de(&normalizar_lista_tags(tags.unwrap_or_default()))?,
            pasta_id,
            pasta_atualizada_em,
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(CriadoOuAtualizado { acao: "criado", laco: ler_por_id(conn, &id)? })
}

/// `atualizar_laco`: o `servidor.ts` repassa os argumentos direto para `mcpAtualizarLaco`.
pub fn atualizar_laco(conn: &Connection, args: &Map<String, Value>, agora: DateTime<Utc>) -> Result<LacoMcp, String> {
    let id = texto(args, "id").unwrap_or_default();
    let m = Mudancas {
        titulo: texto(args, "titulo"),
        texto: texto(args, "texto"),
        cor_fita: texto(args, "corFita"),
        fixado: args.get("fixado").and_then(Value::as_bool),
        tags: lista(args, "tags"),
        lembrar_em: anulavel(args, "lembrarEm"),
        recorrencia: anulavel(args, "recorrencia"),
        intervalo: intervalo(args),
        oculto_ate: anulavel(args, "ocultoAte"),
        canal_origem: anulavel(args, "canalOrigem"),
        ..Mudancas::default()
    };
    aplicar_mudancas(conn, &id, m, &iso(agora))
}

/// Hora local para UTC; a hora que não existe (salto do horário de verão) anda para frente como no JS.
fn para_utc(n: NaiveDateTime) -> Result<DateTime<Utc>, String> {
    lacos::local_para_utc(&lacos::fuso(), &n).ok_or_else(|| "Falha ao calcular o proximo ciclo.".to_string())
}

/// `setMonth(mes + 1)` do JS: dia que não existe no mês seguinte transborda para o outro.
fn mais_um_mes(n: NaiveDateTime) -> NaiveDateTime {
    let d = n.date();
    let (ano, mes) = if d.month() == 12 { (d.year() + 1, 1) } else { (d.year(), d.month() + 1) };
    let primeiro = NaiveDate::from_ymd_opt(ano, mes, 1).unwrap_or(d);
    (primeiro + Duration::days(d.day() as i64 - 1)).and_time(n.time())
}

/// `calcularProximoCicloRecorrente` de `src/contracts/laco.ts`, no fuso local como o Node.
pub fn proximo_ciclo(recorrencia: &str, intervalo: i64, lembrar_em: Option<&str>, agora: DateTime<Utc>) -> Result<(String, String), String> {
    let passo = intervalo.max(1);
    if recorrencia == "intervalo-horas" {
        let proximo = iso(agora + Duration::hours(passo));
        return Ok((proximo.clone(), proximo));
    }
    let base_atual = lembrar_em.and_then(lacos::ler_data);
    let base = base_atual.filter(|b| *b > agora).unwrap_or(agora).with_timezone(&lacos::fuso()).naive_local();
    let hora = match base_atual {
        Some(b) => {
            let local = b.with_timezone(&lacos::fuso());
            NaiveTime::from_hms_opt(local.hour(), local.minute(), 0).unwrap_or_default()
        }
        None => NaiveTime::from_hms_opt(9, 0, 0).unwrap_or_default(),
    };
    let base = base.date().and_time(hora);
    let mut proximo = match recorrencia {
        "diaria" => base + Duration::days(1),
        "dias-uteis" => {
            let mut d = base + Duration::days(1);
            while matches!(d.weekday(), Weekday::Sat | Weekday::Sun) {
                d += Duration::days(1);
            }
            d
        }
        "semanal" => base + Duration::days(7),
        "mensal" => mais_um_mes(base),
        "intervalo-dias" => base + Duration::days(passo),
        _ => base,
    };
    while para_utc(proximo)? <= agora {
        proximo += Duration::days(1);
    }
    let proximo_utc = para_utc(proximo)?;
    let inicio_do_dia = para_utc(proximo.date().and_time(NaiveTime::MIN))?;
    let oculto = if inicio_do_dia > agora { inicio_do_dia } else { proximo_utc };
    Ok((iso(proximo_utc), iso(oculto)))
}

/// `mcpDesfazerLaco`: recorrente some hoje e volta no próximo ciclo com os itens desmarcados.
pub fn desfazer_laco(conn: &Connection, id: &str, agora: DateTime<Utc>) -> Result<LacoMcp, String> {
    let atual = ler_por_id(conn, id)?;
    let agora_iso = iso(agora);
    if let Some(recorrencia) = atual.recorrencia.as_deref().filter(|r| !r.is_empty()) {
        let (proximo, oculto) = proximo_ciclo(recorrencia, atual.intervalo_recorrencia, atual.lembrar_em.as_deref(), agora)?;
        let itens: Vec<ItemChecklist> = atual.itens.into_iter().map(|i| ItemChecklist { concluido: false, ..i }).collect();
        conn.execute(
            "UPDATE lacos SET
               itens_json = ?1, lembrar_em = ?2, oculto_ate = ?3, notificado_em = NULL, estado = 'ativo',
               desfeito_em = ?4, updated_at = ?4, sync_version = sync_version + 1
             WHERE id = ?5 AND deleted_at IS NULL",
            params![json_de(&itens)?, proximo, oculto, agora_iso, id],
        )
        .map_err(|e| e.to_string())?;
        return ler_por_id(conn, id);
    }
    conn.execute(
        "UPDATE lacos SET estado = 'desfeito', desfeito_em = ?1, updated_at = ?1, sync_version = sync_version + 1
         WHERE id = ?2 AND deleted_at IS NULL",
        params![agora_iso, id],
    )
    .map_err(|e| e.to_string())?;
    ler_por_id(conn, id)
}

/// `mcpReamarrarLaco`.
pub fn reamarrar_laco(conn: &Connection, id: &str, agora: DateTime<Utc>) -> Result<LacoMcp, String> {
    conn.execute(
        "UPDATE lacos SET estado = 'ativo', oculto_ate = NULL, desfeito_em = NULL, updated_at = ?1,
           sync_version = sync_version + 1
         WHERE id = ?2 AND deleted_at IS NULL",
        params![iso(agora), id],
    )
    .map_err(|e| e.to_string())?;
    ler_por_id(conn, id)
}

#[derive(Serialize)]
pub struct Excluido {
    pub excluido: bool,
}

/// `mcpExcluirLaco`: exclusão lógica. Igual ao Node, não confere se o id existe.
pub fn excluir_laco(conn: &Connection, id: &str, agora: DateTime<Utc>) -> Result<Excluido, String> {
    let agora_iso = iso(agora);
    conn.execute(
        "UPDATE lacos SET deleted_at = ?1, updated_at = ?1, sync_version = sync_version + 1 WHERE id = ?2",
        params![agora_iso, id],
    )
    .map_err(|e| e.to_string())?;
    Ok(Excluido { excluido: true })
}

pub fn id_de(args: &Map<String, Value>) -> String {
    texto(args, "id").unwrap_or_default()
}
