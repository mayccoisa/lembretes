#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

fn main() {
    // A ponte do MCP sai antes do app: nada de janela, bandeja, atalho nem instância única.
    if std::env::args().any(|a| a == "--mcp-ponte") {
        std::process::exit(lembretes_lib::rodar_ponte_mcp());
    }
    lembretes_lib::run()
}
