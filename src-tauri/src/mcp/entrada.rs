//! Validação da entrada das ferramentas pelo próprio `inputSchema` publicado em
//! `mcp/contrato/ferramentas.json` (o JSON Schema que o zod do servidor Node gera).
//! Cobre só as palavras do contrato: type, properties, required, additionalProperties, default,
//! enum, anyOf, items, minLength, maxLength, maxItems, minimum e maximum. Tamanho de texto conta
//! unidades UTF-16, como o `.length` do JavaScript.
use serde_json::{Map, Value};

/// Valida `args` contra o esquema de entrada e devolve o objeto com os `default` aplicados.
/// O erro traz o mesmo prefixo do SDK do Node; o detalhe é aproximado do texto do zod.
pub fn validar(nome: &str, esquema: &Value, args: Option<&Value>) -> Result<Map<String, Value>, String> {
    let vazio = Value::Object(Map::new());
    let args = match args {
        None | Some(Value::Null) => &vazio,
        Some(v) => v,
    };
    let falha = |detalhe: String| format!("Input validation error: Invalid arguments for tool {nome}: {detalhe}");
    let Value::Object(objeto) = args else {
        return Err(falha("Invalid input: expected object".into()));
    };
    let propriedades = esquema.get("properties").and_then(Value::as_object).cloned().unwrap_or_default();
    if esquema.get("additionalProperties") == Some(&Value::Bool(false)) {
        if let Some(chave) = objeto.keys().find(|k| !propriedades.contains_key(*k)) {
            return Err(falha(format!("Unrecognized key: \"{chave}\"")));
        }
    }
    let obrigatorias: Vec<&str> = esquema
        .get("required")
        .and_then(Value::as_array)
        .map(|l| l.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    let mut saida = Map::new();
    for (chave, sub) in &propriedades {
        match objeto.get(chave) {
            Some(valor) => {
                conferir(sub, valor).map_err(|m| falha(format!("{chave}: {m}")))?;
                saida.insert(chave.clone(), valor.clone());
            }
            None => {
                if let Some(padrao) = sub.get("default") {
                    saida.insert(chave.clone(), padrao.clone());
                } else if obrigatorias.contains(&chave.as_str()) {
                    return Err(falha(format!("{chave}: Invalid input: expected {}", tipo_esperado(sub))));
                }
            }
        }
    }
    Ok(saida)
}

fn tipo_esperado(esquema: &Value) -> String {
    esquema.get("type").and_then(Value::as_str).unwrap_or("value").to_string()
}

fn tamanho_js(texto: &str) -> u64 {
    texto.encode_utf16().count() as u64
}

fn conferir(esquema: &Value, valor: &Value) -> Result<(), String> {
    if let Some(opcoes) = esquema.get("anyOf").and_then(Value::as_array) {
        return if opcoes.iter().any(|o| conferir(o, valor).is_ok()) {
            Ok(())
        } else {
            Err("Invalid input".into())
        };
    }
    if let Some(lista) = esquema.get("enum").and_then(Value::as_array) {
        if !lista.contains(valor) {
            let nomes: Vec<String> = lista.iter().map(Value::to_string).collect();
            return Err(format!("Invalid option: expected one of {}", nomes.join("|")));
        }
    }
    match esquema.get("type").and_then(Value::as_str) {
        Some("string") => {
            let Some(texto) = valor.as_str() else { return Err("Invalid input: expected string".into()) };
            let n = tamanho_js(texto);
            if let Some(min) = esquema.get("minLength").and_then(Value::as_u64) {
                if n < min {
                    return Err(format!("Too small: expected string to have >={min} characters"));
                }
            }
            if let Some(max) = esquema.get("maxLength").and_then(Value::as_u64) {
                if n > max {
                    return Err(format!("Too big: expected string to have <={max} characters"));
                }
            }
        }
        Some("boolean") if !valor.is_boolean() => return Err("Invalid input: expected boolean".into()),
        Some("null") if !valor.is_null() => return Err("Invalid input: expected null".into()),
        Some(tipo @ ("number" | "integer")) => {
            let Some(n) = valor.as_f64() else { return Err("Invalid input: expected number".into()) };
            if tipo == "integer" && n.fract() != 0.0 {
                return Err("Invalid input: expected int".into());
            }
            if let Some(min) = esquema.get("minimum").and_then(Value::as_f64) {
                if n < min {
                    return Err(format!("Too small: expected number to be >={min}"));
                }
            }
            if let Some(max) = esquema.get("maximum").and_then(Value::as_f64) {
                if n > max {
                    return Err(format!("Too big: expected number to be <={max}"));
                }
            }
        }
        Some("array") => {
            let Some(itens) = valor.as_array() else { return Err("Invalid input: expected array".into()) };
            if let Some(max) = esquema.get("maxItems").and_then(Value::as_u64) {
                if itens.len() as u64 > max {
                    return Err(format!("Too big: expected array to have <={max} items"));
                }
            }
            if let Some(sub) = esquema.get("items") {
                for (i, item) in itens.iter().enumerate() {
                    conferir(sub, item).map_err(|m| format!("{i}: {m}"))?;
                }
            }
        }
        Some("object") if !valor.is_object() => return Err("Invalid input: expected object".into()),
        _ => {}
    }
    Ok(())
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::mcp::ferramentas;
    use serde_json::json;

    fn validar_em(nome: &str, args: Value) -> Result<Map<String, Value>, String> {
        let esquema = &ferramentas::ferramenta(nome).expect("ferramenta publicada")["inputSchema"];
        validar(nome, esquema, Some(&args))
    }

    #[test]
    fn recusa_o_que_o_esquema_do_node_recusa() {
        let recusados = [
            ("criar_ou_atualizar_laco", json!({"titulo": "a".repeat(241)})),
            ("criar_ou_atualizar_laco", json!({"titulo": "x", "itensChecklist": vec!["i"; 81]})),
            ("criar_ou_atualizar_laco", json!({"titulo": "x", "itensChecklist": ["um", ""]})),
            ("criar_ou_atualizar_laco", json!({"titulo": "x", "tags": ["a", "b", "c", "d", "e", "f"]})),
            ("criar_ou_atualizar_laco", json!({"titulo": "x", "intervaloRecorrencia": 0})),
            ("criar_ou_atualizar_laco", json!({"titulo": "x", "intervaloRecorrencia": 366})),
            ("criar_ou_atualizar_laco", json!({"titulo": "x", "intervaloRecorrencia": 1.5})),
            ("criar_ou_atualizar_laco", json!({"titulo": "x", "corFita": "roxo"})),
            ("criar_ou_atualizar_laco", json!({"titulo": "x", "recorrencia": "anual"})),
            ("criar_ou_atualizar_laco", json!({"titulo": "x", "prioridade": "alta"})),
            ("criar_ou_atualizar_laco", json!({"titulo": "x", "pasta": ""})),
            ("atualizar_laco", json!({"id": "", "titulo": "x"})),
            ("atualizar_laco", json!({"titulo": "x"})),
            ("desfazer_laco", json!({"id": ""})),
            ("reamarrar_laco", json!({})),
            ("excluir_laco", json!({"id": 12})),
            ("renomear_pasta", json!({"pasta": "Casa"})),
            ("apagar_pasta", json!({"pasta": "Casa", "forcar": true})),
            ("mover_laco_para_pasta", json!({"id": "l1"})),
        ];
        for (nome, args) in recusados {
            let erro = validar_em(nome, args.clone()).expect_err(&format!("{nome} deveria recusar {args}"));
            assert!(erro.starts_with(&format!("Input validation error: Invalid arguments for tool {nome}: ")), "{erro}");
        }
    }

    #[test]
    fn aceita_limites_e_aplica_default() {
        let ok = validar_em("criar_ou_atualizar_laco", json!({"titulo": "b".repeat(240), "lembrarEm": null})).unwrap();
        assert_eq!(ok["corFita"], "ambar");
        assert_eq!(ok["intervaloRecorrencia"], 1);
        assert!(validar_em("atualizar_laco", json!({"id": "l1", "lembrarEm": null})).is_ok());
        assert!(validar_em("mover_laco_para_pasta", json!({"id": "l1", "pasta": null})).is_ok());
        assert!(validar_em("criar_ou_atualizar_laco", json!({"titulo": "x", "intervaloRecorrencia": 365})).is_ok());
    }
}
