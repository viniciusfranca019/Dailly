---
type: Feature
title: Imagens coladas
description: As imagens coladas no whiteboard viram arquivos images/<sha256>.<ext> ao lado do banco, servidos pela API; o corpo da entrada guarda só a linha que aponta para elas.
tags: [whiteboard, imagens, api, backup]
status: stable
since: 0.1.33
generated: { by: regulus/claude-opus-5-5, at: 2026-12-09T01:00:00-03:00 }
---

# O que faz

- Ctrl+V de um print no whiteboard (Daily Log, corpo da tarefa, comentários) manda a
  imagem para a API e põe a linha de imagem num bloco logo abaixo do cursor, desenhado como
  imagem no editor e na timeline. Se o upload falha, a linha de erro da tela diz por
  quê e nenhum bloco entra.
- `POST /images` recebe os bytes crus de um PNG, JPEG, GIF ou WebP e devolve
  `{ "url": "/api/images/<sha256>.<ext>" }`. O tipo vem dos bytes, não do header.
- `GET /images/<sha256>.<ext>` serve a imagem com o content-type dela, `nosniff` e
  cache imutável: a URL nunca muda de conteúdo.
- O arquivo mora em `images/`, ao lado do banco: `~/.config/dailly/images/` no
  `make start`, `/data/images` na imagem Docker (já dentro do volume) e
  `server/images/` no `make dev` (fora do git).

# Regras

- **O nome é o hash do conteúdo.** O mesmo print colado duas vezes é um arquivo só,
  e um arquivo nunca muda depois de gravado.
- **Sem tabela.** A referência é a linha de imagem do markdown (`![]` seguido da URL) no corpo da
  entrada; uma tabela repetiria o que o corpo já diz.
- **Apagar o bloco não apaga o arquivo.** Outra entrada pode apontar para o mesmo
  hash, e um backup antigo também. A limpeza dos órfãos é a atividade
  `labs/limpeza-imagens`: sem referência **e** mais velho que N dias.
- 415 para o que não é PNG, JPEG, GIF ou WebP (SVG incluído: é um documento que
  roda script); 413 acima de 10 MB; 400 para um nome fora de `<sha256>.<ext>`; 404
  para um nome sem arquivo.

# Backup

Os arquivos são imutáveis e gravados antes de a entrada apontar para eles. Então o
backup tira o snapshot do SQLite **primeiro** e copia `images/` **depois**, só
acrescentando (nunca apaga): todo snapshot acha todas as imagens que referencia, e
cada dia sobe só o que é novo. Quem faz isso é o job `.jobs/dailly` da Workstation, a
partir da versão 0.4.14 dela (PR viniciusfranca019/Workstation#110). **Ordem de merge:**
esse PR antes deste; até ele entrar, o backup leva só o `.sqlite` e as imagens ficam sem
cópia.

# Onde mora

- `server/src/modules/images/`: o store em arquivo e as rotas.
- `packages/whiteboard-core/src/blocks/image.ts`: o bloco; só `/api/images/<sha256>.<ext>` vira imagem.
- `ui/src/capabilities/whiteboard/adapters/dom/`: o renderer e o colar (`pasteImage`).
- `ui/src/shared/images.ts` e `ui/src/adapters/http-images-client.ts`: a port e o cliente HTTP.
