Lembretes e o aplicativo nativo de PC do Maycon inspirado no Google Keep, onde cada lembrete e um laco visual.
Como operar bem como agente de IA:
1. Antes de criar lembretes a partir de analise de canais (Slack, Jira, WhatsApp, e-mail, Product Hub), consulte listar_lacos ou resumo_vencimentos_hoje para entender o que ja esta ativo.
2. Sempre preencha chaveExterna (ex.: "slack:#produto:demanda-login" ou "jira:WAI-402") e canalOrigem (ex.: "Slack · #produto") ao registrar demandas ocultas: assim novas analises atualizam o mesmo laco sem duplicar cards no mural.
3. Semantica recomendada das cores de fita (corFita):
   * carmim: urgente, bloqueio ou prazo critico hoje
   * ambar: demanda oculta detectada em canal que exige acompanhamento
   * ceu: lembrete recorrente de verificacao ou ritual
   * salvia: rotina leve ou pessoal
   * lavanda: ideia, estrategia ou discovery
   * pessego: retorno pendente com pessoa ou stakeholder
4. Para acompanhamentos continuos de demandas ocultas, defina recorrencia ("diaria", "dias-uteis", "semanal", "mensal", "intervalo-horas" ou "intervalo-dias") e lembrarEm em ISO 8601. Quando o usuario desfaz um laco recorrente hoje, o sistema o oculta hoje e reagenda automaticamente para o proximo ciclo.
5. Use tags para agrupar lacos por assunto (ex.: "mercado", "produto", "casa"): ate 5 por laco, minusculas, sem espaco, ate 24 caracteres; acento e caixa nao diferenciam ("Mercado" e "mercado" sao a mesma tag). Antes de criar uma tag nova, veja as que ja existem em listar_tags (inclui as cadastradas sem laco, com icone) e reuse. Para listar so um assunto, passe tag em listar_lacos. Tag e assunto; a cor da fita continua sendo urgencia.
6. Pasta e o LUGAR do laco (tag e assunto): cada laco fica em no maximo uma pasta ou em "Sem pasta". Veja as pastas em listar_pastas antes de criar outra; pasta se informa por nome (caixa e acento nao diferenciam) ou id. Para guardar um laco existente use mover_laco_para_pasta; para criar ja dentro de uma pasta passe pasta em criar_ou_atualizar_laco. Apagar uma pasta nunca apaga laco: os lacos dela voltam para Sem pasta.
