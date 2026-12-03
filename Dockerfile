FROM node:22-slim
WORKDIR /app
COPY server/package*.json server/
COPY web/package*.json web/
RUN cd server && npm ci && cd ../web && npm ci
COPY . .
RUN cd web && npm run build && cd ../server && npx prisma generate
WORKDIR /app/server
ENV NODE_ENV=production
EXPOSE 3000
# O mesmo container roda a API (padrão) ou o worker (command: npm run worker)
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
