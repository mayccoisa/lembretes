# Lugares isolados e celular novo

Decidido com o dono em 20/12/2026, depois de ver o mural com dado de exemplo no PC (1366×768) e no celular (375×812).

## Problema

No PC e no /app, a lateral tem duas seleções ao mesmo tempo: a visão (Entrada, Todos, Hoje, Próximos, Desfeitos) e a pasta. Uma filtra a outra: abrir Hoje com Orbitals aberta mostra "Hoje · Orbitals" com 1 laço, embora a pasta tenha 6. O dono quer ver tudo o que tem na pasta, e isso não tem nada a ver com Hoje.

No celular, a pasta fica escondida num seletor no título, a faixa de chips mistura estado e tag, os cartões saem em duas colunas estreitas e cada cartão mostra editar, fixar e excluir o tempo todo.

## Decisões

| ID | Decisão |
| --- | --- |
| LI-1 | Cada item da lateral é um **lugar isolado**: Entrada, Hoje, Todos os laços, Próximos, Desfeitos e cada pasta (mais Sem pasta). Só um fica selecionado. Escolher um lugar troca o lugar; nunca soma filtro. |
| LI-2 | A **pasta mostra tudo dela em seções**: Entrada, Fixados, Ativos, Próximos e, no fim, Desfeitos recolhido (abre num clique). Seção vazia não aparece. |
| LI-3 | **Tag continua filtro por cima** do lugar aberto (lateral e botão Tag). O título mostra o lugar e a tag ativa vira um chip removível ao lado do título. |
| LI-4 | **Ordenar é por lugar**: Data de criação (mais novo primeiro), Data de vencimento (mais próximo primeiro, sem data no fim) e Minha ordem (arrastar). Cada lugar lembra a própria escolha (preferência local). O botão fica junto do título do lugar. Padrão: Hoje em vencimento, os demais na escolha global antiga. |
| LI-5 | **Hoje mostra o que vence hoje e os atrasados**, com Atrasados numa seção própria no topo. |
| LI-6 | **Celular usa gaveta igual à lateral do PC**: botão de menu abre a mesma lista; o topo mostra o nome do lugar, busca, ordenar e ⋮. Some a faixa de chips de estado. |
| LI-7 | Celular com **uma coluna de cartão compacto**: título em até 2 linhas, texto em até 2, data e tag numa linha. (fatia 2) |
| LI-8 | Celular **esconde editar, fixar e excluir do cartão**: tocar abre o laço; fixar, mover e excluir ficam no modal e no segurar. (fatia 2) |

## Fatias

1. **Lugares isolados**: LI-1 a LI-6, no PC, /app e celular. Laço novo criado com uma pasta aberta nasce nela (regra que já existe).
2. **Cartões do celular**: LI-7 e LI-8.

## Régua

Boot no limite de 120 KB (119,8 na v0.16.0): o que for novo e não aparece no primeiro desenho carrega sob demanda.
