FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV DATABASE_URL=postgresql://generate:generate@localhost:5432/generate?schema=public

COPY package.json package-lock.json ./
RUN npm ci
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY tsconfig.json prisma.config.ts ./
COPY apps/api ./apps/api
COPY prisma ./prisma
COPY scripts ./scripts
RUN npx prisma generate
RUN npm run build

FROM build AS migrate
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed"]

FROM build AS production-deps
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY --from=production-deps --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=production-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/scripts/bootstrap-admin.mjs ./scripts/bootstrap-admin.mjs

USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:3001/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/apps/api/src/server.js"]
