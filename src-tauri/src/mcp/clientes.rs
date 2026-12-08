//! Conectar IA, fatias 5 e 6: grava a entrada `lembretes` na configuração do Claude Desktop
//! (JSON, via ponte `--mcp-ponte`) e do Codex (TOML, HTTP com Bearer).
//! Regras: preserva as outras entradas, faz `.bak` antes de gravar e nunca grava por cima de
//! arquivo que não entende (RN-14: a tela mostra o trecho para copiar). As pastas base são
//! injetadas, então os testes rodam em pasta temporária sem tocar na configuração real.
use serde_json::{json, Map, Value};
use std::fs;
use std::path::{Path, PathBuf};

pub const NOME_SERVIDOR: &str = "lembretes";

/// Pastas de onde os caminhos de configuração saem. Em produção vêm das variáveis do Windows.
#[derive(Debug, Clone)]
pub struct Bases {
    pub appdata: PathBuf,
    pub localappdata: PathBuf,
    pub codex_home: PathBuf,
}

impl Bases {
    pub fn do_sistema() -> Result<Self, String> {
        let var = |nome: &str| std::env::var_os(nome).map(PathBuf::from);
        let perfil = var("USERPROFILE").ok_or("Sem pasta do usuário (USERPROFILE).")?;
        Ok(Bases {
            appdata: var("APPDATA").unwrap_or_else(|| perfil.join("AppData").join("Roaming")),
            localappdata: var("LOCALAPPDATA").unwrap_or_else(|| perfil.join("AppData").join("Local")),
            codex_home: var("CODEX_HOME").unwrap_or_else(|| perfil.join(".codex")),
        })
    }
}

/// Instalação comum primeiro (`%APPDATA%\Claude`); se ela não existe, a da Microsoft Store
/// (`%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude`). Nenhuma: `None`.
pub fn caminho_claude_desktop(bases: &Bases) -> Option<PathBuf> {
    let comum = bases.appdata.join("Claude");
    if comum.is_dir() {
        return Some(comum.join("claude_desktop_config.json"));
    }
    let pacotes = fs::read_dir(bases.localappdata.join("Packages")).ok()?;
    pacotes
        .flatten()
        .filter(|p| p.file_name().to_string_lossy().starts_with("Claude_"))
        .map(|p| p.path().join("LocalCache").join("Roaming").join("Claude"))
        .find(|p| p.is_dir())
        .map(|p| p.join("claude_desktop_config.json"))
}

pub fn caminho_codex(bases: &Bases) -> PathBuf {
    bases.codex_home.join("config.toml")
}

pub fn entrada_claude_desktop(exe: &str, token: &str) -> Value {
    json!({ "command": exe, "args": ["--mcp-ponte"], "env": { "LEMBRETES_TOKEN": token } })
}

/// Mescla a entrada no JSON existente. Arquivo ausente ou vazio vira objeto novo; JSON inválido
/// ou que não é objeto devolve erro e nada é gravado.
pub fn mesclar_claude_desktop(conteudo: Option<&str>, exe: &str, token: &str) -> Result<String, String> {
    let texto = conteudo.map(|c| c.trim_start_matches('\u{feff}').trim()).unwrap_or("");
    let mut raiz: Map<String, Value> = if texto.is_empty() {
        Map::new()
    } else {
        match serde_json::from_str::<Value>(texto) {
            Ok(Value::Object(m)) => m,
            _ => return Err("O arquivo de configuração do Claude Desktop não é um JSON válido. Nada foi gravado.".into()),
        }
    };
    let servidores = raiz.entry("mcpServers").or_insert_with(|| Value::Object(Map::new()));
    let Some(servidores) = servidores.as_object_mut() else {
        return Err("O campo mcpServers do Claude Desktop não é um objeto. Nada foi gravado.".into());
    };
    servidores.insert(NOME_SERVIDOR.into(), entrada_claude_desktop(exe, token));
    serde_json::to_string_pretty(&Value::Object(raiz)).map_err(|e| e.to_string())
}

fn texto_toml(valor: &str) -> String {
    serde_json::to_string(valor).unwrap_or_default()
}

pub fn bloco_codex(url: &str, token: &str) -> String {
    format!(
        "[mcp_servers.{NOME_SERVIDOR}]\nurl = {}\nhttp_headers = {{ Authorization = {} }}\n",
        texto_toml(url),
        texto_toml(&format!("Bearer {token}"))
    )
}

/// Cabeçalho de tabela (`[x]` ou `[[x]]`) sem o comentário do fim; `None` se a linha não é cabeçalho.
fn cabecalho(linha: &str) -> Option<String> {
    let t = linha.trim();
    if !t.starts_with('[') {
        return None;
    }
    let sem_comentario = t.split(" #").next().unwrap_or(t).trim();
    Some(sem_comentario.trim_start_matches('[').trim_end_matches(']').trim().to_string())
}

/// Troca o bloco `[mcp_servers.lembretes]` (e as subtabelas dele) pelo novo, ou acrescenta no
/// fim. Tudo o mais fica byte a byte. Cabeçalho sem `]` ou string multilinha que o analisador
/// mínimo não acompanha: erro, nada gravado.
pub fn mesclar_codex(conteudo: Option<&str>, url: &str, token: &str) -> Result<String, String> {
    let texto = conteudo.unwrap_or("");
    if texto.contains("\"\"\"") || texto.contains("'''") {
        return Err("O config.toml do Codex tem texto em várias linhas que o Lembretes não edita. Nada foi gravado.".into());
    }
    let alvo = format!("mcp_servers.{NOME_SERVIDOR}");
    let mut saida: Vec<&str> = Vec::new();
    let mut dentro = false;
    let mut trocou = false;
    let bloco = bloco_codex(url, token);
    for linha in texto.lines() {
        if let Some(nome) = cabecalho(linha) {
            let t = linha.trim();
            let fecha = t.split(" #").next().unwrap_or(t).trim_end().ends_with(']');
            if !fecha {
                return Err("O config.toml do Codex tem um cabeçalho incompleto. Nada foi gravado.".into());
            }
            let nome_limpo = nome.replace('"', "");
            let e_alvo = nome_limpo == alvo || nome_limpo.starts_with(&format!("{alvo}."));
            if e_alvo {
                if !trocou {
                    saida.push(bloco.trim_end());
                    trocou = true;
                }
                dentro = true;
                continue;
            }
            if dentro {
                saida.push("");
            }
            dentro = false;
        }
        if !dentro {
            saida.push(linha);
        }
    }
    let mut novo = saida.join("\n");
    if !trocou {
        let base = novo.trim_end().to_string();
        novo = if base.is_empty() { bloco.trim_end().to_string() } else { format!("{base}\n\n{}", bloco.trim_end()) };
    }
    // Uma linha em branco no máximo onde o bloco antigo saiu.
    while novo.contains("\n\n\n") {
        novo = novo.replace("\n\n\n", "\n\n");
    }
    novo.push('\n');
    Ok(novo)
}

/// Copia o arquivo atual para `<nome>.bak` (se existir) e grava o novo por arquivo temporário +
/// troca, para não deixar meio arquivo se o PC desligar no meio.
pub fn gravar_com_backup(caminho: &Path, conteudo: &str) -> Result<Option<PathBuf>, String> {
    let pasta = caminho.parent().ok_or("Caminho de configuração sem pasta.")?;
    fs::create_dir_all(pasta).map_err(|e| format!("Não foi possível criar a pasta da configuração: {e}"))?;
    let backup = if caminho.exists() {
        let mut nome = caminho.as_os_str().to_owned();
        nome.push(".bak");
        let destino = PathBuf::from(nome);
        fs::copy(caminho, &destino).map_err(|e| format!("Não foi possível fazer o backup: {e}"))?;
        Some(destino)
    } else {
        None
    };
    let mut temporario = caminho.as_os_str().to_owned();
    temporario.push(".lembretes-tmp");
    let temporario = PathBuf::from(temporario);
    fs::write(&temporario, conteudo).map_err(|e| format!("Não foi possível gravar a configuração: {e}"))?;
    fs::rename(&temporario, caminho).map_err(|e| {
        let _ = fs::remove_file(&temporario);
        format!("Não foi possível gravar a configuração: {e}")
    })?;
    Ok(backup)
}

fn ler_opcional(caminho: &Path) -> Result<Option<String>, String> {
    match fs::read_to_string(caminho) {
        Ok(t) => Ok(Some(t)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("Não foi possível ler a configuração: {e}")),
    }
}

/// Lê, mescla e grava com backup. Devolve o backup feito (se havia arquivo).
pub fn conectar_claude_desktop(caminho: &Path, exe: &str, token: &str) -> Result<Option<PathBuf>, String> {
    let novo = mesclar_claude_desktop(ler_opcional(caminho)?.as_deref(), exe, token)?;
    gravar_com_backup(caminho, &novo)
}

pub fn conectar_codex(caminho: &Path, url: &str, token: &str) -> Result<Option<PathBuf>, String> {
    let novo = mesclar_codex(ler_opcional(caminho)?.as_deref(), url, token)?;
    gravar_com_backup(caminho, &novo)
}

#[cfg(test)]
mod testes {
    use super::*;

    fn pasta_temp(nome: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("lembretes-clientes-{nome}-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn claude_desktop_arquivo_inexistente_cria_com_backup_nenhum() {
        let pasta = pasta_temp("inexistente");
        let arq = pasta.join("Claude").join("claude_desktop_config.json");
        let bak = conectar_claude_desktop(&arq, "C:\\L\\lembretes.exe", "lmb_x").unwrap();
        assert!(bak.is_none());
        let v: Value = serde_json::from_str(&fs::read_to_string(&arq).unwrap()).unwrap();
        assert_eq!(v["mcpServers"]["lembretes"]["args"][0], "--mcp-ponte");
        assert_eq!(v["mcpServers"]["lembretes"]["env"]["LEMBRETES_TOKEN"], "lmb_x");
    }

    #[test]
    fn claude_desktop_vazio_vira_objeto() {
        let s = mesclar_claude_desktop(Some("  \n"), "e", "t").unwrap();
        assert!(s.contains("\"lembretes\""));
    }

    #[test]
    fn claude_desktop_invalido_nao_grava() {
        let pasta = pasta_temp("invalido");
        let arq = pasta.join("claude_desktop_config.json");
        fs::write(&arq, "{ quebrado").unwrap();
        assert!(conectar_claude_desktop(&arq, "e", "t").is_err());
        assert_eq!(fs::read_to_string(&arq).unwrap(), "{ quebrado");
        assert!(!pasta.join("claude_desktop_config.json.bak").exists());
    }

    #[test]
    fn claude_desktop_preserva_outro_servidor_e_faz_backup() {
        let pasta = pasta_temp("outro");
        let arq = pasta.join("claude_desktop_config.json");
        let original = r#"{"preferences":{"x":1},"mcpServers":{"outro":{"command":"node"},"lembretes":{"command":"velho"}}}"#;
        fs::write(&arq, original).unwrap();
        let bak = conectar_claude_desktop(&arq, "novo.exe", "lmb_y").unwrap().unwrap();
        assert_eq!(fs::read_to_string(bak).unwrap(), original);
        let v: Value = serde_json::from_str(&fs::read_to_string(&arq).unwrap()).unwrap();
        assert_eq!(v["mcpServers"]["outro"]["command"], "node");
        assert_eq!(v["mcpServers"]["lembretes"]["command"], "novo.exe");
        assert_eq!(v["preferences"]["x"], 1);
    }

    #[test]
    fn caminho_claude_prefere_comum_e_cai_na_loja() {
        let raiz = pasta_temp("caminhos");
        let bases = Bases { appdata: raiz.join("Roaming"), localappdata: raiz.join("Local"), codex_home: raiz.join(".codex") };
        assert!(caminho_claude_desktop(&bases).is_none());
        let loja = raiz.join("Local").join("Packages").join("Claude_abc").join("LocalCache").join("Roaming").join("Claude");
        fs::create_dir_all(&loja).unwrap();
        assert_eq!(caminho_claude_desktop(&bases).unwrap(), loja.join("claude_desktop_config.json"));
        fs::create_dir_all(raiz.join("Roaming").join("Claude")).unwrap();
        assert_eq!(caminho_claude_desktop(&bases).unwrap(), raiz.join("Roaming").join("Claude").join("claude_desktop_config.json"));
    }

    #[test]
    fn codex_inexistente_cria_bloco() {
        let s = mesclar_codex(None, "http://127.0.0.1:49872/mcp", "lmb_z").unwrap();
        assert_eq!(s, "[mcp_servers.lembretes]\nurl = \"http://127.0.0.1:49872/mcp\"\nhttp_headers = { Authorization = \"Bearer lmb_z\" }\n");
    }

    #[test]
    fn codex_troca_bloco_e_subtabelas_preservando_o_resto() {
        let original = "model = \"x\"\n\n[mcp_servers.outro]\ncommand = \"node\"\n\n[mcp_servers.lembretes]\nurl = \"velho\"\n\n[mcp_servers.lembretes.env]\nA = \"1\"\n\n[desktop]\ny = 2\n";
        let s = mesclar_codex(Some(original), "http://127.0.0.1:5000/mcp", "lmb_n").unwrap();
        assert!(s.starts_with("model = \"x\"\n\n[mcp_servers.outro]\ncommand = \"node\"\n\n[mcp_servers.lembretes]\nurl = \"http://127.0.0.1:5000/mcp\""));
        assert!(!s.contains("velho") && !s.contains("A = \"1\""));
        assert!(s.ends_with("[desktop]\ny = 2\n"));
        assert_eq!(s.matches("[mcp_servers.lembretes]").count(), 1);
    }

    #[test]
    fn codex_acrescenta_no_fim_e_faz_backup() {
        let pasta = pasta_temp("codex");
        let arq = pasta.join("config.toml");
        fs::write(&arq, "[desktop]\ny = 2\n").unwrap();
        let bak = conectar_codex(&arq, "http://127.0.0.1:49872/mcp", "lmb_b").unwrap().unwrap();
        assert_eq!(fs::read_to_string(bak).unwrap(), "[desktop]\ny = 2\n");
        let s = fs::read_to_string(&arq).unwrap();
        assert!(s.starts_with("[desktop]\ny = 2\n\n[mcp_servers.lembretes]\n"));
    }

    #[test]
    fn codex_que_o_analisador_nao_entende_nao_grava() {
        assert!(mesclar_codex(Some("[quebrado\nx = 1\n"), "u", "t").is_err());
        assert!(mesclar_codex(Some("x = \"\"\"\nlinhas\n\"\"\"\n"), "u", "t").is_err());
    }
}
