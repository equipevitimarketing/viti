# Viti (monorepo)

Sistemas da Vitimarketing que rodam na mesma VPS e compartilham um login único.

| Pasta | O que é | Endereço |
|---|---|---|
| `packages/core` | **Viti Contas**: usuários, clientes (empresas), perfis e login único (cookie `viti_sessao` no domínio `.vitimarketing.com.br`). Banco `viti_core`. | usado por todos |
| `apps/content` | **VitiCONTENT**: 4 perguntas viram estratégia, artigo, carrossel, legendas e vídeo, por cliente. Banco `viti_content`. | content.vitimarketing.com.br |
| `apps/adm` (próximo) | Portal ADM: planos, clientes, treinamento, parcerias, financeiro. Banco `viti_adm`. | adm.vitimarketing.com.br |

Regra de ouro: cada sistema só guarda `empresaId` (texto) e lê clientes e usuários pelo `@viti/core`. Toda consulta é filtrada pela empresa da sessão (`escopoEmpresa`, `podeAcessarEmpresa`).

## Perfis
- Equipe Viti: `root` (tudo, inclusive outros root), `admin` (clientes e equipe), `editor` (produz e edita, não aprova).
- Cliente: `dono` (linha editorial, aprovações e usuários da própria empresa) e `membro` (responde as perguntas e envia vídeos).
- Cada cliente escolhe "revisar antes de publicar" (padrão) ou "publicar direto".

## Rodar local
```bash
cp apps/content/server/.env.example apps/content/server/.env    # ajuste URLs; COOKIE_DOMAIN="" em localhost
cp apps/content/server/.env packages/core/.env
npm ci && npm run db:generate
npm run db:migrate -w @viti/core && npm run db:migrate -w server
npm run seed -w @viti/core -- email@vitimarketing.com.br "Nome" "senha-forte"   # primeiro root
npm run build                       # web
npm start -w server                 # API em :3000 (serve o web)
npm run worker -w server            # outro terminal
```
Sem `ANTHROPIC_API_KEY`, roda em modo demonstração com o conteúdo do Piloto 01.

## Produção (VPS HostGator + Coolify)
`docker compose up -d`. O MySQL cria `viti_core`, `viti_content` e `viti_adm` na primeira subida (`infra/mysql-init.sql`).
Depois: `docker compose exec content npm run seed -w @viti/core -- email "Nome" senha`.

## Fases
1. Painel e texto (feito)
2. Base comum (Viti Contas) e VitiCONTENT com vários clientes, produção agendada (feito)
3. Produção automática: respostas em áudio, artigo no site do cliente, carrossel renderizado e postado
4. Reels: roteiro, gravação do cliente, edição com Opus 5.5, publicação em Instagram, LinkedIn, TikTok e Shorts
5. ADM e Dashboard no mesmo servidor

## Recursos da VPS
O `docker-compose.yml` dá prioridade ao painel e limita os workers. O render (carrossel e vídeo) roda um trabalho por vez, com teto de CPU e memória: com a VPS ocupada, o vídeo demora mais, mas o painel continua rápido. Os limites estão ajustados para caber numa NVMe 4 (2 vCPU, 4 GB); na NVMe 8 dá para subir o teto do render.
