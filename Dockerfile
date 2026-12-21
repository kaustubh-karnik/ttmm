# TTMM — one image with the API and the built web app.
# Runs on any container host (AWS App Runner/ECS, Azure Container Apps, Heroku container, Fly, a VM…).
# Needs only a PostgreSQL DATABASE_URL and a few env vars (see .env.example).

FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/domain/package.json packages/domain/
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build -w @ttmm/web && npm run build -w @ttmm/api

FROM node:22-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/domain/package.json packages/domain/
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
RUN npm ci --omit=dev --workspace @ttmm/api --include-workspace-root=false --no-audit --no-fund

FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=8787 \
    STATIC_DIR=/app/public \
    MIGRATIONS_DIR=/app/drizzle \
    MIGRATE_ON_START=true
WORKDIR /app
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/api/drizzle ./drizzle
COPY --from=build /repo/apps/web/dist ./public
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:${PORT}/healthz || exit 1
CMD ["node", "dist/server.js"]
