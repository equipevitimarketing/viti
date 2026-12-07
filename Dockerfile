# Uma imagem para o VitiCONTENT: roda a API (padrão) ou o worker (command: npm run worker -w server).
FROM node:22-slim
RUN apt-get update -q && apt-get install -yq --no-install-recommends openssl ca-certificates ffmpeg fonts-liberation && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/content/server/package.json apps/content/server/
COPY apps/content/web/package.json apps/content/web/
RUN npm ci
# Chromium do Playwright para o render de vídeo e o print da fonte (container content-render)
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx playwright install --with-deps chromium && rm -rf /var/lib/apt/lists/*
COPY . .
RUN npm run db:generate && npm run build
ENV NODE_ENV=production
EXPOSE 3000
# Migra os dois bancos (Viti Contas e VitiCONTENT) e sobe a API.
CMD ["sh", "-c", "npm run db:migrate -w @viti/core && npm run db:migrate -w server && npm start -w server"]
