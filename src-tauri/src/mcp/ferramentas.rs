//! Ferramentas do MCP local sobre o mesmo SQLite do app.
//! O `tools/list` sai de `mcp/contrato/ferramentas.json` (gerado do servidor Node), com as 14
//! ferramentas na mesma ordem, nome, descrição, anotações e esquemas. Fatia 3a: as de leitura
//! respondem daqui; fatia 3b: as escritas de laço e de pasta também.
use super::{entrada, escritas, pastas_escrita};
use super::lacos::{self, LacoMcp};
use chrono::{DateTime, Utc};
use rusqlite::Connection;
use serde::Serialize;
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::sync::OnceLock;

/// Guia do agente, comum aos dois servidores.
const GUIA_BRUTO: &str = include_str!("../../../mcp/contrato/guia-agente.md");
/// `tools/list` do servidor Node, gerado por `npx tsx mcp/contrato/gerar.ts`.
const FERRAMENTAS_JSON: &str = include_str!("../../../mcp/contrato/ferramentas.json");

pub fn guia_agente() -> &'static str {
    GUIA_BRUTO.trim_end()
}

pub const CORES: [&str; 6] = ["carmim", "ambar", "salvia", "ceu", "lavanda", "pessego"];
pub const RECORRENCIAS: [&str; 6] = ["diaria", "dias-uteis", "semanal", "mensal", "intervalo-horas", "intervalo-dias"];

/// As 14 ferramentas exatamente como o Node publica.
pub fn lista_publicada() -> &'static [Value] {
    static LISTA: OnceLock<Vec<Value>> = OnceLock::new();
    LISTA.get_or_init(|| serde_json::from_str(FERRAMENTAS_JSON).expect("mcp/contrato/ferramentas.json invalido"))
}

/// Ferramenta que muda o banco (readOnlyHint false no contrato): depois de sucesso, avisa as janelas.
pub fn e_escrita(nome: &str) -> bool {
    ferramenta(nome).is_some_and(|f| f["annotations"]["readOnlyHint"] != true)
}

pub fn ferramenta(nome: &str) -> Option<&'static Value> {
    lista_publicada().iter().find(|f| f["name"] == nome)
}

/// Erro de ferramenta. `Validacao` sai como texto puro (igual ao SDK do Node);
/// `Execucao` sai como `{"erro": ...}` (igual ao `catch` do `registrar` no `servidor.ts`).
#[derive(Debug, PartialEq)]
pub enum ErroFerramenta {
    Validacao(String),
    Execucao(String),
}

/// Saída de sucesso: `dados` para o `structuredContent` e o texto `{"dados":...}` com a ordem de
/// chaves do Node (o texto vem da struct, não do `Value`, que reordena as chaves).
pub type Saida = (Value, String);

/// Despacho das ferramentas: valida a entrada pelo `inputSchema` do contrato (defaults aplicados)
/// e chama a implementação. `None` quando o nome não está no contrato.
pub fn executar(conn: &Connection, nome: &str, args: Option<&Value>, agora: DateTime<Utc>) -> Option<Result<Saida, ErroFerramenta>> {
    let publicada = ferramenta(nome)?;
    let args = match entrada::validar(nome, &publicada["inputSchema"], args) {
        Ok(a) => a,
        Err(m) => return Some(Err(ErroFerramenta::Validacao(m))),
    };
    Some(executar_validado(conn, nome, &args, agora).map_err(ErroFerramenta::Execucao))
}

fn executar_validado(conn: &Connection, nome: &str, args: &Map<String, Value>, agora: DateTime<Utc>) -> Result<Saida, String> {
    match nome {
        "entender_lembretes" => entender(conn, agora).and_then(para_valor),
        "resumo_vencimentos_hoje" => resumo_vencimentos_hoje(conn, agora).and_then(para_valor),
        "listar_lacos" => lacos::listar_lacos(conn, args, agora).and_then(para_valor),
        "listar_pastas" => listar_pastas(conn).and_then(para_valor),
        "listar_tags" => listar_tags(conn).and_then(para_valor),
        "criar_ou_atualizar_laco" => escritas::criar_ou_atualizar_laco(conn, args, agora).and_then(para_valor),
        "atualizar_laco" => escritas::atualizar_laco(conn, args, agora).and_then(para_valor),
        "desfazer_laco" => escritas::desfazer_laco(conn, &escritas::id_de(args), agora).and_then(para_valor),
        "reamarrar_laco" => escritas::reamarrar_laco(conn, &escritas::id_de(args), agora).and_then(para_valor),
        "excluir_laco" => escritas::excluir_laco(conn, &escritas::id_de(args), agora).and_then(para_valor),
        "criar_pasta" => pastas_escrita::criar_pasta(conn, args, agora).and_then(para_valor),
        "renomear_pasta" => pastas_escrita::renomear_pasta(conn, args, agora).and_then(para_valor),
        "apagar_pasta" => pastas_escrita::apagar_pasta(conn, args, agora).and_then(para_valor),
        "mover_laco_para_pasta" => pastas_escrita::mover_laco_para_pasta(conn, args, agora).and_then(para_valor),
        _ => Err(format!("Ferramenta desconhecida: {nome}")),
    }
}

fn para_valor<T: Serialize>(dados: T) -> Result<Saida, String> {
    let texto = serde_json::to_string(&dados).map_err(|e| e.to_string())?;
    let valor = serde_json::to_value(&dados).map_err(|e| e.to_string())?;
    Ok((valor, format!("{{\"dados\":{texto}}}")))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResumoHoje {
    pub total_ativos_visiveis: u32,
    pub total_agendados_proximo_ciclo: u32,
    pub total_vencendo_hoje: u32,
    pub total_ja_no_horario_ou_atrasados: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResumoVencimentos {
    #[serde(flatten)]
    pub totais: ResumoHoje,
    pub lembretes_de_hoje: Vec<LacoMcp>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entender {
    pub guia: &'static str,
    pub cores_disponiveis: [&'static str; 6],
    pub recorrencias_disponiveis: [&'static str; 6],
    pub resumo_hoje: ResumoHoje,
}

/// `mcpResumoHoje`: "hoje" é o dia local da máquina, como o `new Date()` do Node.
pub fn resumo_vencimentos_hoje(conn: &Connection, agora: DateTime<Utc>) -> Result<ResumoVencimentos, String> {
    let fim_de_hoje = lacos::fim_do_dia_local(agora)?;
    let todos = lacos::listar_todos(conn)?;
    let mut totais = ResumoHoje {
        total_ativos_visiveis: 0,
        total_agendados_proximo_ciclo: 0,
        total_vencendo_hoje: 0,
        total_ja_no_horario_ou_atrasados: 0,
    };
    let mut de_hoje = Vec::new();
    for laco in todos {
        let oculto = laco.oculto_ate_proximo_ciclo(agora);
        if oculto {
            totais.total_agendados_proximo_ciclo += 1;
        } else if laco.estado == "ativo" {
            totais.total_ativos_visiveis += 1;
        }
        if laco.vence_hoje(agora, fim_de_hoje) {
            totais.total_vencendo_hoje += 1;
            if laco.lembrar_em.as_deref().and_then(lacos::ler_data).is_some_and(|d| d <= agora) {
                totais.total_ja_no_horario_ou_atrasados += 1;
            }
            de_hoje.push(laco);
        }
    }
    Ok(ResumoVencimentos { totais, lembretes_de_hoje: de_hoje })
}

pub fn entender(conn: &Connection, agora: DateTime<Utc>) -> Result<Entender, String> {
    Ok(Entender {
        guia: guia_agente(),
        cores_disponiveis: CORES,
        recorrencias_disponiveis: RECORRENCIAS,
        resumo_hoje: resumo_vencimentos_hoje(conn, agora)?.totais,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PastaMcp {
    pub id: String,
    pub nome: String,
    pub ordem: Option<String>,
    pub lacos_ativos: u32,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SemPasta {
    pub lacos_ativos: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListaPastas {
    pub total: usize,
    pub pastas: Vec<PastaMcp>,
    pub sem_pasta: SemPasta,
}

/// Mesmas regras de `mcpListarPastas`: laço com pasta apagada conta como Sem pasta.
pub fn listar_pastas(conn: &Connection) -> Result<ListaPastas, String> {
    let vivas = lacos::pastas_vivas(conn)?;
    let mut stmt = conn
        .prepare(
            "SELECT pasta_id, COUNT(*) FROM lacos
             WHERE deleted_at IS NULL AND estado = 'ativo' GROUP BY pasta_id",
        )
        .map_err(|e| e.to_string())?;
    let linhas = stmt
        .query_map([], |row| Ok((row.get::<_, Option<String>>(0)?, row.get::<_, u32>(1)?)))
        .map_err(|e| e.to_string())?;
    let mut por_pasta: HashMap<String, u32> = HashMap::new();
    let mut sem_pasta = 0;
    for linha in linhas {
        let (pasta_id, total) = linha.map_err(|e| e.to_string())?;
        match pasta_id.filter(|id| vivas.iter().any(|p| &p.id == id)) {
            Some(id) => *por_pasta.entry(id).or_insert(0) += total,
            None => sem_pasta += total,
        }
    }
    let pastas: Vec<PastaMcp> = vivas
        .into_iter()
        .map(|p| PastaMcp {
            lacos_ativos: por_pasta.get(&p.id).copied().unwrap_or(0),
            id: p.id,
            nome: p.nome,
            ordem: p.ordem,
            created_at: p.created_at,
            updated_at: p.updated_at,
        })
        .collect();
    Ok(ListaPastas { total: pastas.len(), pastas, sem_pasta: SemPasta { lacos_ativos: sem_pasta } })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagMcp {
    pub nome: String,
    pub icone: Option<String>,
    pub lacos_ativos: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListaTags {
    pub total: usize,
    pub tags: Vec<TagMcp>,
}

/// Mesmas regras de `mcpListarTags`: as tags usadas nos laços vivos (contando só os ativos) e as do
/// cadastro, que dão o nome e o ícone. A chave é o nome normalizado sem acento.
pub fn listar_tags(conn: &Connection) -> Result<ListaTags, String> {
    let mut por_chave: HashMap<String, TagMcp> = HashMap::new();
    let mut stmt = conn
        .prepare("SELECT tags_json, estado FROM lacos WHERE deleted_at IS NULL")
        .map_err(|e| e.to_string())?;
    let linhas = stmt
        .query_map([], |row| Ok((row.get::<_, Option<String>>(0)?, row.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    for linha in linhas {
        let (tags_json, estado) = linha.map_err(|e| e.to_string())?;
        let brutas: Vec<String> = tags_json
            .as_deref()
            .and_then(|j| serde_json::from_str::<Vec<Value>>(j).ok())
            .unwrap_or_default()
            .into_iter()
            .filter_map(|v| v.as_str().map(str::to_string))
            .collect();
        for nome in lacos::normalizar_lista_tags(brutas) {
            let chave = lacos::sem_acento(&lacos::normalizar_tag(&nome));
            if chave.is_empty() {
                continue;
            }
            let atual = por_chave.entry(chave).or_insert(TagMcp { nome, icone: None, lacos_ativos: 0 });
            if estado == "ativo" {
                atual.lacos_ativos += 1;
            }
        }
    }
    for tag in crate::db::listar_tags_cadastro(conn)?.into_iter().filter(|t| t.deleted_at.is_none()) {
        let ativos = por_chave.get(&tag.chave).map(|t| t.lacos_ativos).unwrap_or(0);
        por_chave.insert(tag.chave, TagMcp { nome: tag.nome, icone: tag.icone, lacos_ativos: ativos });
    }
    let mut tags: Vec<TagMcp> = por_chave.into_values().collect();
    // Aproxima o localeCompare pt-BR do Node: sem acento e sem caixa primeiro, depois o nome.
    tags.sort_by(|a, b| {
        let chave = |t: &TagMcp| lacos::sem_acento(&t.nome).to_lowercase();
        chave(a).cmp(&chave(b)).then_with(|| a.nome.cmp(&b.nome))
    });
    Ok(ListaTags { total: tags.len(), tags })
}
