//! Leitura de laços e pastas para o MCP com as mesmas regras do servidor Node:
//! `lacoEstaOcultoAteProximoCiclo` e `lacoVenceHoje` (src/contracts/laco.ts), `temTag`
//! (src/contracts/tags.ts), `chaveNomePasta` e `ordenarPastas` (src/contracts/pastas.ts) e o
//! resolvedor de pasta de `mcp/banco.ts`.
use crate::db::{ItemChecklist, Pasta};
use chrono::{DateTime, Duration, LocalResult, NaiveDate, NaiveDateTime, NaiveTime, Offset, TimeZone, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::{Map, Value};
use std::cmp::Ordering;
use std::collections::HashMap;

const TAMANHO_MAXIMO_TAG: usize = 24;
const TAMANHO_MAXIMO_NOME_PASTA: usize = 40;
const MAXIMO_TAGS: usize = 5;

/// Tira o acento como `normalize('NFD').replace(/\p{M}/gu, '')`, para o alfabeto latino
/// (o app é em português). Marca combinante solta também sai.
pub fn sem_acento(valor: &str) -> String {
    valor
        .chars()
        .filter(|c| !('\u{0300}'..='\u{036F}').contains(c))
        .map(|c| match c {
            'À' | 'Á' | 'Â' | 'Ã' | 'Ä' | 'Å' | 'Ā' | 'Ă' | 'Ą' => 'A',
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' => 'a',
            'Ç' | 'Ć' | 'Ĉ' | 'Ċ' | 'Č' => 'C',
            'ç' | 'ć' | 'ĉ' | 'ċ' | 'č' => 'c',
            'Ď' => 'D',
            'ď' => 'd',
            'È' | 'É' | 'Ê' | 'Ë' | 'Ē' | 'Ĕ' | 'Ė' | 'Ę' | 'Ě' => 'E',
            'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ĕ' | 'ė' | 'ę' | 'ě' => 'e',
            'Ĝ' | 'Ğ' | 'Ġ' | 'Ģ' => 'G',
            'ĝ' | 'ğ' | 'ġ' | 'ģ' => 'g',
            'Ĥ' => 'H',
            'ĥ' => 'h',
            'Ì' | 'Í' | 'Î' | 'Ï' | 'Ĩ' | 'Ī' | 'Ĭ' | 'Į' | 'İ' => 'I',
            'ì' | 'í' | 'î' | 'ï' | 'ĩ' | 'ī' | 'ĭ' | 'į' => 'i',
            'Ĵ' => 'J',
            'ĵ' => 'j',
            'Ķ' => 'K',
            'ķ' => 'k',
            'Ĺ' | 'Ļ' | 'Ľ' => 'L',
            'ĺ' | 'ļ' | 'ľ' => 'l',
            'Ñ' | 'Ń' | 'Ņ' | 'Ň' => 'N',
            'ñ' | 'ń' | 'ņ' | 'ň' => 'n',
            'Ò' | 'Ó' | 'Ô' | 'Õ' | 'Ö' | 'Ō' | 'Ŏ' | 'Ő' => 'O',
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ō' | 'ŏ' | 'ő' => 'o',
            'Ŕ' | 'Ŗ' | 'Ř' => 'R',
            'ŕ' | 'ŗ' | 'ř' => 'r',
            'Ś' | 'Ŝ' | 'Ş' | 'Š' => 'S',
            'ś' | 'ŝ' | 'ş' | 'š' => 's',
            'Ţ' | 'Ť' => 'T',
            'ţ' | 'ť' => 't',
            'Ù' | 'Ú' | 'Û' | 'Ü' | 'Ũ' | 'Ū' | 'Ŭ' | 'Ů' | 'Ű' | 'Ų' => 'U',
            'ù' | 'ú' | 'û' | 'ü' | 'ũ' | 'ū' | 'ŭ' | 'ů' | 'ű' | 'ų' => 'u',
            'Ŵ' => 'W',
            'ŵ' => 'w',
            'Ý' | 'Ŷ' | 'Ÿ' => 'Y',
            'ý' | 'ÿ' | 'ŷ' => 'y',
            'Ź' | 'Ż' | 'Ž' => 'Z',
            'ź' | 'ż' | 'ž' => 'z',
            outro => outro,
        })
        .collect()
}

/// `normalizarTag`: sem espaço nas pontas, sem `#` inicial, minúscula, só letra, número, `_` e `-`.
pub fn normalizar_tag(bruta: &str) -> String {
    bruta
        .trim()
        .trim_start_matches('#')
        .to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
        .take(TAMANHO_MAXIMO_TAG)
        .collect()
}

pub fn mesma_tag(a: &str, b: &str) -> bool {
    sem_acento(&normalizar_tag(a)) == sem_acento(&normalizar_tag(b))
}

pub fn tem_tag(tags: &[String], tag: &str) -> bool {
    tags.iter().any(|t| mesma_tag(t, tag))
}

/// Tags lidas do banco como `lerTagsJson`: normalizadas, sem repetir e no máximo 5.
pub fn normalizar_lista_tags(tags: Vec<String>) -> Vec<String> {
    let mut saida: Vec<String> = Vec::new();
    for tag in tags.iter().map(|t| normalizar_tag(t)).filter(|t| !t.is_empty()) {
        if !saida.iter().any(|t| mesma_tag(t, &tag)) && saida.len() < MAXIMO_TAGS {
            saida.push(tag);
        }
    }
    saida
}

fn normalizar_nome_pasta(bruto: &str) -> String {
    let unido = bruto.split_whitespace().collect::<Vec<_>>().join(" ");
    unido.chars().take(TAMANHO_MAXIMO_NOME_PASTA).collect::<String>().trim().to_string()
}

/// `chaveNomePasta`: sem acento e sem diferença de caixa.
pub fn chave_nome_pasta(nome: &str) -> String {
    sem_acento(&normalizar_nome_pasta(nome)).to_lowercase()
}

/// `ordenarPastas`: ordem manual primeiro, depois o nome sem acento e sem caixa.
pub fn ordenar_pastas(pastas: &mut [Pasta]) {
    pastas.sort_by(|a, b| match (&a.ordem, &b.ordem) {
        (Some(oa), Some(ob)) if oa != ob => oa.cmp(ob),
        (Some(_), None) => Ordering::Less,
        (None, Some(_)) => Ordering::Greater,
        _ => chave_nome_pasta(&a.nome).cmp(&chave_nome_pasta(&b.nome)),
    });
}

/// Pastas vivas na ordem do app.
pub fn pastas_vivas(conn: &Connection) -> Result<Vec<Pasta>, String> {
    let mut pastas = crate::db::listar_pastas(conn)?;
    ordenar_pastas(&mut pastas);
    Ok(pastas)
}

/// Lê data como o `new Date()` do Node: ISO com fuso; data só ("2026-12-10") é meia-noite UTC;
/// data e hora sem fuso, com T ou espaço, é hora local.
/// Fuso das datas locais do app. Nos testes fica fixo em America/Sao_Paulo (-03:00, sem horário
/// de verão desde 2019) para os casos de contrato não dependerem do fuso da máquina.
#[cfg(not(test))]
pub fn fuso() -> chrono::Local {
    chrono::Local
}

#[cfg(test)]
pub fn fuso() -> chrono::FixedOffset {
    chrono::FixedOffset::west_opt(3 * 3600).expect("fuso fixo")
}

pub fn ler_data(bruto: &str) -> Option<DateTime<Utc>> {
    if let Ok(d) = DateTime::parse_from_rfc3339(bruto) {
        return Some(d.with_timezone(&Utc));
    }
    if let Ok(dia) = NaiveDate::parse_from_str(bruto, "%Y-%m-%d") {
        return Some(dia.and_time(NaiveTime::MIN).and_utc());
    }
    for formato in ["%Y-%m-%dT%H:%M:%S%.f", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M:%S%.f", "%Y-%m-%d %H:%M"] {
        if let Ok(n) = NaiveDateTime::parse_from_str(bruto, formato) {
            return local_para_utc(&fuso(), &n);
        }
    }
    None
}

/// Hora local para UTC como o JS: na hora repetida (fim do horário de verão) vale a primeira; na
/// hora que não existe (início do horário de verão) empurra para frente pelo tamanho do salto,
/// lendo com o fuso de antes da virada. Nunca falha por causa do salto.
pub fn local_para_utc<Tz: TimeZone>(fuso: &Tz, n: &NaiveDateTime) -> Option<DateTime<Utc>> {
    match fuso.from_local_datetime(n) {
        LocalResult::Single(d) => Some(d.with_timezone(&Utc)),
        LocalResult::Ambiguous(a, b) => Some(a.with_timezone(&Utc).min(b.with_timezone(&Utc))),
        LocalResult::None => {
            let antes = fuso.from_local_datetime(&(*n - Duration::hours(3))).earliest()?;
            let deslocamento = antes.offset().fix().local_minus_utc();
            Some((*n - Duration::seconds(i64::from(deslocamento))).and_utc())
        }
    }
}

/// `setHours(23, 59, 59, 999)` no dia local de `agora`.
pub fn fim_do_dia_local(agora: DateTime<Utc>) -> Result<DateTime<Utc>, String> {
    agora
        .with_timezone(&fuso())
        .date_naive()
        .and_hms_milli_opt(23, 59, 59, 999)
        .and_then(|n| fuso().from_local_datetime(&n).latest())
        .map(|d| d.with_timezone(&Utc))
        .ok_or_else(|| "Falha ao calcular o fim do dia.".to_string())
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PastaDoLaco {
    pub id: String,
    pub nome: String,
}

/// Laço como o MCP devolve, na ordem de chaves do `lacoSchema` de `mcp/servidor.ts`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LacoMcp {
    pub id: String,
    pub titulo: String,
    pub modo: String,
    pub texto: String,
    pub itens: Vec<ItemChecklist>,
    pub cor_fita: String,
    pub imagem_url: Option<String>,
    pub imagem_nome: Option<String>,
    pub fixado: bool,
    pub ordem: Option<String>,
    pub tags: Vec<String>,
    pub lembrar_em: Option<String>,
    pub notificado_em: Option<String>,
    pub recorrencia: Option<String>,
    pub intervalo_recorrencia: i64,
    pub oculto_ate: Option<String>,
    pub chave_externa: Option<String>,
    pub canal_origem: Option<String>,
    pub estado: String,
    pub desfeito_em: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
    pub sync_version: i64,
    pub pasta_id: Option<String>,
    pub pasta: Option<PastaDoLaco>,
}

impl LacoMcp {
    pub fn oculto_ate_proximo_ciclo(&self, agora: DateTime<Utc>) -> bool {
        self.estado == "ativo" && self.oculto_ate.as_deref().and_then(ler_data).is_some_and(|d| d > agora)
    }

    pub fn vence_hoje(&self, agora: DateTime<Utc>, fim_de_hoje: DateTime<Utc>) -> bool {
        if self.estado != "ativo" || self.deleted_at.is_some() || self.oculto_ate_proximo_ciclo(agora) {
            return false;
        }
        self.lembrar_em.as_deref().and_then(ler_data).is_some_and(|alvo| alvo <= fim_de_hoje)
    }
}

/// `mcpListarTodos`: laços vivos na ordem do mural, com a pasta viva anexada (apagada vira null).
pub fn listar_todos(conn: &Connection) -> Result<Vec<LacoMcp>, String> {
    let pastas: HashMap<String, PastaDoLaco> = pastas_vivas(conn)?
        .into_iter()
        .map(|p| (p.id.clone(), PastaDoLaco { id: p.id, nome: p.nome }))
        .collect();
    Ok(crate::db::listar_lacos(conn)?
        .into_iter()
        .map(|l| {
            let pasta = l.pasta_id.as_ref().and_then(|id| pastas.get(id).cloned());
            para_mcp(l, pasta)
        })
        .collect())
}

/// `lerPorId` sem carregar o mural: um SELECT do laço vivo e outro da pasta viva dele.
pub fn ler_um(conn: &Connection, id: &str) -> Result<LacoMcp, String> {
    let laco = crate::db::ler_laco_vivo(conn, id)?.ok_or_else(|| format!("Laco nao encontrado: {id}"))?;
    let pasta = match laco.pasta_id.as_deref() {
        Some(pasta_id) => conn
            .query_row(
                "SELECT id, nome FROM pastas WHERE id = ?1 AND deleted_at IS NULL",
                params![pasta_id],
                |r| Ok(PastaDoLaco { id: r.get(0)?, nome: r.get(1)? }),
            )
            .optional()
            .map_err(|e| e.to_string())?,
        None => None,
    };
    Ok(para_mcp(laco, pasta))
}

fn para_mcp(l: crate::db::Laco, pasta: Option<PastaDoLaco>) -> LacoMcp {
    LacoMcp {
            pasta,
            id: l.id,
            titulo: l.titulo,
            modo: l.modo,
            texto: l.texto,
            itens: l.itens,
            cor_fita: l.cor_fita,
            imagem_url: l.imagem_url,
            imagem_nome: l.imagem_nome,
            fixado: l.fixado,
            ordem: l.ordem,
            tags: normalizar_lista_tags(l.tags),
            lembrar_em: l.lembrar_em,
            notificado_em: l.notificado_em,
            recorrencia: l.recorrencia,
            intervalo_recorrencia: l.intervalo_recorrencia,
            oculto_ate: l.oculto_ate,
            chave_externa: l.chave_externa,
            canal_origem: l.canal_origem,
            estado: l.estado,
            desfeito_em: l.desfeito_em,
            created_at: l.created_at,
            updated_at: l.updated_at,
            deleted_at: l.deleted_at,
            sync_version: l.sync_version,
            pasta_id: l.pasta_id,
    }
}

fn descrever_pastas(pastas: &[&Pasta]) -> String {
    if pastas.is_empty() {
        return "nenhuma".into();
    }
    pastas.iter().map(|p| format!("\"{}\" (id {})", p.nome, p.id)).collect::<Vec<_>>().join(", ")
}

/// `resolverPasta` de `mcp/banco.ts`: id ou nome sem caixa e acento, com as mesmas mensagens.
pub fn resolver_pasta(conn: &Connection, bruto: &str) -> Result<PastaDoLaco, String> {
    let referencia = bruto.trim();
    if referencia.is_empty() {
        return Err("Informe o nome ou o id da pasta. Para deixar o laco em Sem pasta, mande pasta: null.".into());
    }
    let pastas = pastas_vivas(conn)?;
    let todas: Vec<&Pasta> = pastas.iter().collect();
    let para_laco = |p: &Pasta| PastaDoLaco { id: p.id.clone(), nome: p.nome.clone() };
    if let Some(p) = pastas.iter().find(|p| p.id == referencia) {
        return Ok(para_laco(p));
    }
    let chave = chave_nome_pasta(referencia);
    let por_nome: Vec<&Pasta> = pastas.iter().filter(|p| chave_nome_pasta(&p.nome) == chave).collect();
    match por_nome.len() {
        1 => return Ok(para_laco(por_nome[0])),
        n if n > 1 => {
            return Err(format!(
                "O nome \"{referencia}\" corresponde a {n} pastas: {}. Repita passando o id da pasta.",
                descrever_pastas(&por_nome)
            ))
        }
        _ => {}
    }
    let apagada: Option<String> = conn
        .query_row("SELECT nome FROM pastas WHERE id = ?1 AND deleted_at IS NOT NULL", params![referencia], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    if let Some(nome) = apagada {
        return Err(format!(
            "A pasta \"{nome}\" (id {referencia}) foi apagada. Pastas existentes: {}. Use criar_pasta para criar outra.",
            descrever_pastas(&todas)
        ));
    }
    let parecidas: Vec<&Pasta> = if chave.is_empty() {
        Vec::new()
    } else {
        pastas
            .iter()
            .filter(|p| {
                let outra = chave_nome_pasta(&p.nome);
                outra.contains(&chave) || chave.contains(&outra)
            })
            .collect()
    };
    let sugestao = if parecidas.is_empty() {
        String::new()
    } else {
        format!(" Talvez voce quis dizer: {}.", descrever_pastas(&parecidas))
    };
    Err(format!(
        "A pasta \"{referencia}\" nao existe.{sugestao} Pastas existentes: {}. Use listar_pastas para ver os ids ou criar_pasta para criar a pasta antes.",
        descrever_pastas(&todas)
    ))
}

#[derive(Serialize)]
pub struct ListaLacos {
    pub total: usize,
    pub lacos: Vec<LacoMcp>,
}

fn texto_de<'a>(args: &'a Map<String, Value>, chave: &str) -> Option<&'a str> {
    args.get(chave).and_then(Value::as_str).filter(|s| !s.is_empty())
}

fn booleano(args: &Map<String, Value>, chave: &str) -> bool {
    args.get(chave).and_then(Value::as_bool).unwrap_or(false)
}

/// `listar_lacos` do `servidor.ts`, filtro por filtro e na mesma ordem. `args` já validado.
pub fn listar_lacos(conn: &Connection, args: &Map<String, Value>, agora: DateTime<Utc>) -> Result<ListaLacos, String> {
    let pasta = texto_de(args, "pasta");
    let sem_pasta = booleano(args, "semPasta");
    if pasta.is_some() && sem_pasta {
        return Err("Use pasta ou semPasta, nao os dois: um laco esta em uma pasta ou em Sem pasta.".into());
    }
    let pasta_filtro = pasta.map(|p| resolver_pasta(conn, p)).transpose()?;
    let fim_de_hoje = fim_do_dia_local(agora)?;
    let mut lista = listar_todos(conn)?;

    if let Some(alvo) = &pasta_filtro {
        lista.retain(|l| l.pasta.as_ref().is_some_and(|p| p.id == alvo.id));
    } else if sem_pasta {
        lista.retain(|l| l.pasta.is_none());
    }

    match args.get("visao").and_then(Value::as_str).unwrap_or("ativos") {
        "ativos" => lista.retain(|l| l.estado == "ativo" && !l.oculto_ate_proximo_ciclo(agora)),
        "agendados" => lista.retain(|l| l.oculto_ate_proximo_ciclo(agora)),
        "desfeitos" => lista.retain(|l| l.estado == "desfeito"),
        _ => {}
    }

    if booleano(args, "somenteHoje") {
        lista.retain(|l| l.vence_hoje(agora, fim_de_hoje));
    }

    if let Some(canal) = texto_de(args, "canalOrigem") {
        let alvo = canal.trim().to_lowercase();
        lista.retain(|l| l.canal_origem.as_deref().unwrap_or("").to_lowercase().contains(&alvo));
    }

    if let Some(busca) = texto_de(args, "busca") {
        let termo = busca.trim().to_lowercase();
        let termo_tag = termo.strip_prefix('#').unwrap_or(&termo).to_string();
        lista.retain(|l| {
            l.titulo.to_lowercase().contains(&termo)
                || l.texto.to_lowercase().contains(&termo)
                || l.itens.iter().any(|i| i.texto.to_lowercase().contains(&termo))
                || (!termo_tag.is_empty() && l.tags.iter().any(|t| t.contains(&termo_tag)))
        });
    }

    if let Some(tag) = texto_de(args, "tag") {
        lista.retain(|l| tem_tag(&l.tags, tag));
    }

    Ok(ListaLacos { total: lista.len(), lacos: lista })
}

#[cfg(test)]
mod testes_datas {
    use super::*;
    use chrono::{FixedOffset, NaiveDate};

    /// Fuso de teste com salto de horário de verão: em 18/10/2026 a meia-noite local vira 01:00
    /// (de -03:00 para -02:00), como o Brasil fazia até 2019.
    #[derive(Clone, Copy, Debug)]
    struct FusoComSalto;

    fn virada_local() -> (NaiveDateTime, NaiveDateTime) {
        let dia = NaiveDate::from_ymd_opt(2026, 10, 18).unwrap();
        (dia.and_hms_opt(0, 0, 0).unwrap(), dia.and_hms_opt(1, 0, 0).unwrap())
    }

    impl TimeZone for FusoComSalto {
        type Offset = FixedOffset;
        fn from_offset(_: &FixedOffset) -> Self {
            FusoComSalto
        }
        fn offset_from_local_date(&self, local: &NaiveDate) -> LocalResult<FixedOffset> {
            self.offset_from_local_datetime(&local.and_time(NaiveTime::MIN))
        }
        fn offset_from_local_datetime(&self, local: &NaiveDateTime) -> LocalResult<FixedOffset> {
            let (inicio, fim) = virada_local();
            if *local < inicio {
                LocalResult::Single(FixedOffset::west_opt(3 * 3600).unwrap())
            } else if *local < fim {
                LocalResult::None
            } else {
                LocalResult::Single(FixedOffset::west_opt(2 * 3600).unwrap())
            }
        }
        fn offset_from_utc_date(&self, utc: &NaiveDate) -> FixedOffset {
            self.offset_from_utc_datetime(&utc.and_time(NaiveTime::MIN))
        }
        fn offset_from_utc_datetime(&self, utc: &NaiveDateTime) -> FixedOffset {
            let virada_utc = virada_local().0 + Duration::hours(3);
            FixedOffset::west_opt(if *utc < virada_utc { 3 * 3600 } else { 2 * 3600 }).unwrap()
        }
    }

    #[test]
    fn hora_que_nao_existe_anda_para_frente_como_o_js() {
        // new Date(2026, 9, 18, 0, 30) no fuso de São Paulo de 2018 dá 01:30 local, 03:30Z.
        let n = virada_local().0 + Duration::minutes(30);
        let utc = local_para_utc(&FusoComSalto, &n).expect("sem erro no salto");
        assert_eq!(utc.to_rfc3339(), "2026-10-18T03:30:00+00:00");
        let depois = local_para_utc(&FusoComSalto, &virada_local().1).unwrap();
        assert_eq!(depois.to_rfc3339(), "2026-10-18T03:00:00+00:00");
    }

    #[test]
    fn ler_data_aceita_data_so_e_data_com_espaco() {
        assert_eq!(ler_data("2026-12-10").unwrap().to_rfc3339(), "2026-12-10T00:00:00+00:00");
        let com_espaco = ler_data("2026-12-10 09:00").unwrap();
        assert_eq!(Some(com_espaco), ler_data("2026-12-10T09:00"));
        assert_eq!(ler_data("2026-12-10 09:00:30"), ler_data("2026-12-10T09:00:30"));
        assert_eq!(ler_data("10/12/2026"), None);
    }
}
