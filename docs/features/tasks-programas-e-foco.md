---
type: Feature
title: Tasks, programas e foco
description: Um programa junta tarefas de qualquer board sob um objetivo e uma janela, e tem comentários e labels próprios; o foco põe um programa ou uma tarefa avulsa em P0, P1 ou P2. Duas visões do Tasks, Programas e Foco, a linha do programa no painel da tarefa, e os programas no MCP.
tags: [tasks, programa, foco, prioridade, comentários, labels, filtro, mcp]
status: stable
since: 0.1.30
generated: { by: regulus/claude-opus-5-6, at: 2026-12-23T14:20:00-03:00 }
---

# O que faz

- O seletor de visão do Tasks ganha **Programas** e **Foco**, ao lado de Board e Lista.
  As duas cruzam todos os boards.
- **Programas** lista cada programa com o objetivo, a janela ("25/11/2026 a 19/12/2026"),
  o "sai quando" e as tarefas dele (chave, título e status). "Novo programa" abre o
  formulário; só o nome é obrigatório. Um campo em cada programa recebe a chave de uma
  tarefa (`LAB-5`) e a põe nele. A chave de uma tarefa da lista abre o painel dela, no
  board dela.
- Cada programa tem o seletor de foco: fora de foco, P0, P1 ou P2.
- Cada programa tem o seletor de estado: ativo, concluído ou cancelado (programa-estado).
  Os ativos vêm em cima; os concluídos e cancelados ficam no fim, num grupo
  "Concluídos e cancelados (N)" que abre recolhido e abre e fecha no clique. Cada um
  mostra o selo "concluído" ou "cancelado", e o seletor de foco dele fica desligado até
  ser reaberto. Sem programa fechado, o grupo não aparece; com todos fechados, a página
  diz "Nenhum programa ativo".
- A lista de tarefas de cada programa abre recolhida, atrás do botão "Tarefas (N)", que
  abre e fecha só aquele programa (programa-tarefas-toggle). Programa sem tarefa diz
  "sem tarefas", sem botão. Pôr uma tarefa pelo campo do card abre a lista, para mostrar
  que ela entrou.
- Cada programa tem **labels** (programa-labels): o campo "+ label" do card põe uma que
  já existe ou cria a que falta, e o × tira. Cada mudança é gravada na hora.
- No topo de Programas, as labels que algum programa usa viram o **filtro**: ligar uma
  mostra só os programas com ela, ligar outra soma (OU), e com nenhuma ligada aparecem
  todos. O chip **sem label** mostra os que não têm nenhuma e soma com os outros; ele só
  aparece quando há programas com e sem label. O corte vale para os ativos e para o grupo "Concluídos e cancelados (N)", que
  conta só os que passam. "Limpar filtro" desliga. Se só os fechados passam, a página
  diz "nenhum programa ativo com esse filtro".
- **Comentários** em cada programa abre os comentários do próprio programa, do mais
  antigo ao mais novo, com a data e a hora no fuso, e o editor no fim: o mesmo do painel
  da tarefa ([Tasks, painel](/features/tasks-painel.md)). "Comentar" ou Ctrl+Enter envia;
  vazio não é enviado; o envio que falha mostra o erro e deixa o texto no editor; o ✕
  pede confirmação. É onde o dono comenta para a próxima sessão do programa ler.
- **Foco** mostra P0, P1 e P2, cada um com o que está nele, na ordem em que entrou, e
  "Tirar do foco" em cada item. Uma tarefa sem programa entra pela chave e pelo nível.
- O painel de uma tarefa de programa diz o programa ("Dailly v1"), e o nível quando o
  programa está em foco ("foco P0 · Dailly v1").
- No Board e na Lista, acima das colunas, dois filtros ao lado do de label: **programa**
  (um chip por programa) e **foco** (P0, P1 e P2). O de programa mostra as tarefas dos
  programas ligados, com todos os status. O de foco mostra as avulsas do nível e as
  tarefas dos programas do nível, sem as de status concluído ou cancelado. Os chips de
  um filtro somam; os filtros juntos mostram o que passa em todos. "Limpar filtro"
  desliga os três.

| Recusa | Mensagem |
|--------|----------|
| Nome vazio | o nome é obrigatório |
| Fim da janela antes do início | o fim da janela vem depois do início |
| Data fora de AAAA-MM-DD | a data da janela é AAAA-MM-DD |
| Tarefa que já está noutro programa | LAB-5 já está no programa Dailly v1 |
| Tarefa de programa posta em foco | LAB-5 é do programa Dailly v1: ponha o programa em foco |
| Label que não existe | contém uma label que não existe |
| Programa concluído ou cancelado posto em foco | o programa Dailly v1 está fechado: reabra o programa para pô-lo em foco |

# Regras

- Os conceitos são os do modelo de atividades do Workstation: o programa é um conjunto
  de tarefas com uma finalidade, numa janela; o foco é o nível de atenção de um programa
  ou de uma tarefa avulsa.
- **O programa guarda as tarefas dele** (RN1 do [PRD do Tasks](/prd/tasks.md)): a tarefa
  não ganha campo. Uma tarefa fica em um programa só.
- **Só entra no foco o que não tem programa**: o programa, ou a tarefa avulsa. A tarefa
  de um programa herda o nível dele. A avulsa em foco que entra num programa perde o
  foco dela, porque passa a valer o do programa.
- O teto de cada nível não é aplicado: a lista mostra quantos itens tem.
- **O programa tem estado** (programa-estado): `active`, `done` ou `canceled`, e
  qualquer um vai para qualquer outro, então reabrir é voltar a `active`. Nasce `active`,
  e os programas de antes da migration 13 também são `active`. **Concluir ou cancelar
  tira o programa do foco**, e programa fechado não volta ao foco enquanto não for
  reaberto ("o programa Dailly v1 está fechado: reabra o programa para pô-lo em foco",
  409). `PATCH /programs/:id {status}` responde o programa; estado desconhecido é 400 no
  campo `status`, programa que não existe é 404.
- `GET/POST /programs`, `POST /programs/:id/tasks {key}`, `GET /tasks/:key/program`,
  `GET /focus` e `PUT /focus {program | task, level}` (`level: null` tira do foco).
  Recusa de formato é 400 com o campo; tarefa noutro programa e tarefa de programa em
  foco são 409; programa ou tarefa que não existe é 404.
- **A label do programa é a label global** (programa-labels, RN13 do
  [PRD do Tasks](/prd/tasks.md)): a mesma lista das tarefas e do Daily Log, ligada ao
  programa em `task_program_labels` (migration 14), porque o programa não é uma Entry.
  Apagar a label a tira dos programas, e o programa continua. `PUT /programs/:id/labels
  {labelIds}` troca o conjunto todo e responde o programa; label que não existe é 400 no
  campo `labelIds` e nada muda, programa que não existe é 404.
- O filtro de programas é da visão Programas: não corta o Board nem a Lista. Continua
  ligado ao ir ao Board e voltar, e recarregar o desliga. Criar um programa limpa o
  filtro, porque ele nasce sem label e sumiria.
- **O comentário do programa é do programa** (programa-comentarios): mora em
  `task_program_comments` (migration 12), com o formato e a regra do corpo do comentário
  de tarefa, e vai junto com o programa. Não aparece nos comentários das tarefas dele nem
  no Daily Log (RN14). Dois do mesmo instante ficam na ordem em que foram gravados.
  `GET /programs/:id/comments`, `POST /programs/:id/comments {body}` (201) e
  `DELETE /programs/:id/comments/:id` (204). Vazio é 400 ("o comentário é obrigatório"),
  um campo além de `body` é 400 nomeando o campo; programa que não existe é 404
  "programa não encontrado"; comentário que não existe, de outro programa ou de uma
  tarefa é 404 "comentário não encontrado".
- No [MCP](/features/mcp.md), `list_programs` dá o id de cada programa, e
  `list_program_comments`, `add_program_comment` e `delete_program_comment` recebem esse
  id, como as tools de tarefa recebem a chave: o nome pode mudar, o id não.
- O filtro de foco esconde o que acabou pela categoria do status (`completed`,
  `canceled`), nunca pelo nome, então renomear "Done" não muda nada. O corte é feito na
  tela, sobre o board, os programas e o foco já lidos. Uma leitura de programas ou de
  foco que falha mostra o erro no lugar dos chips e desliga aquele filtro; o board
  continua.

# Onde mora

- `packages/tasks-core/src/program.ts` (modelo e recusas) e o `TaskStore`, com a suíte de
  contrato
- `server/src/modules/tasks/` (migrations 11 a 14, store SQLite, rotas)
- `mcp/src/programs.ts` (as tools de programa)
- `ui/src/modules/tasks/model/scope-filter.ts` (os cortes dos filtros, sem DOM)
- `ui/src/modules/tasks/ui/programs/`, `ui/src/shared/programs.ts`,
  `ui/src/adapters/http-programs-client.ts`

# Entregue

No card LAB-9, em 2026-11-25, numa pilha de dois PRs: a API em 0.1.29 (#65), as telas em 0.1.30. Os filtros de
programa e de foco em 0.1.31 (#68). Os comentários do programa e os programas no MCP em
0.1.32, sem card (programa-comentarios, passo 18 do foco dailly-v1). O estado do
programa (concluído, cancelado, reaberto) na API e no MCP em 0.1.35, e o grupo recolhido
da visão Programas em 0.1.36, numa pilha de dois PRs sem card (programa-estado). A lista
de tarefas recolhida em 0.1.37, sem card (programa-tarefas-toggle). As labels do programa
e o filtro da visão Programas em 0.1.39, sem card (programa-labels), e o chip "sem label"
em 0.1.40 (programa-sem-label).

# Limites

- Fecha (concluído, cancelado) e reabre programa, mas não arquiva, e não tem resultado
  nem avaliação.
- Não tira uma tarefa de um programa, e não tem programa dentro de programa.
- No MCP, a leitura dos programas, o estado, as labels e os comentários deles: criar programa, pôr
  tarefa e foco ficam na tela.
- Comentário de programa não tem resposta, menção nem edição, como o de tarefa.
- Uma tarefa criada com o filtro de programa ou de foco ligado não entra no programa nem no
  foco, então some da tela até o filtro ser limpo.
