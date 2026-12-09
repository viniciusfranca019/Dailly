version: 0.1.33

- A API guarda imagens: `POST /images` recebe um PNG, JPEG, GIF ou WebP e o grava como `images/<sha256>.<ext>` ao lado do banco (`~/.config/dailly/images/`, `/data/images` na imagem Docker); `GET /images/<nome>` o serve. Sem migration. É a metade de servidor do colar imagem no whiteboard.
