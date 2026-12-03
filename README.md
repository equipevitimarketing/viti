# VitiCONTENT

Painel interno da Vitimarketing: 4 perguntas viram estratégia, artigo, carrossel, legendas por rede e vídeo; tudo passa por revisão e aprovação antes de publicar.

## Partes
- `server/`: API Fastify + Prisma (MySQL) + fila BullMQ (Redis). `src/worker.ts` gera as peças com a API do Claude (`claude-opus-5-5`, structured outputs, fallback de recusa ligado).
- `server/src/prompts/`: voz da Viti e regras por rede. É aqui que se ajusta o estilo das peças.
- `web/`: React + Vite, no padrão do Design System Viti.

## Rodar local
```bash
cd server && cp .env.example .env   # ajuste DATABASE_URL/REDIS_URL
npm i && npx prisma migrate deploy && npx prisma generate
npm run seed -- email@vitimarketing.com.br "Nome" senha
npm start            # API em :3000 (serve o build do web)
npm run worker       # outro terminal
cd ../web && npm i && npm run build   # ou npm run dev (proxy para :3000)
```
Sem `ANTHROPIC_API_KEY`, roda em modo demonstração com o conteúdo do Piloto 01.

## Produção
`docker compose up -d` (ou o mesmo compose no Coolify). Depois: `docker compose exec app npm run seed -- email "Nome" senha`.

## Fases
1. Painel e texto (feito)
2. Render do carrossel (PNG/JPG e PDF) com Playwright
3. Publicação via webhooks do Make, mídia temporária no R2, acervo no Drive
4. Vídeo: upload do bruto, transcrição e edição Motion Fino
5. TikTok pela API oficial, área do cliente, HeyGen
