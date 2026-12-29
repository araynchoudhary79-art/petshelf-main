# =============================================================================
# PetShelf API — Production Multi-Stage Dockerfile (pnpm monorepo)
# Build context: repository root
#   docker build -f docker/api.Dockerfile -t petshelf-api:local .
# =============================================================================

# --- Stage 1: Builder ---
FROM node:22-slim AS builder

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN apt-get update && apt-get install -y --no-install-recommends \
      openssl \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable \
    && corepack prepare pnpm@12.30.1 --activate

WORKDIR /app

# Copy workspace manifests first for optimal layer caching
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY packages/shared-types/package.json ./packages/shared-types/package.json
COPY apps/api/package.json ./apps/api/package.json

RUN pnpm install --frozen-lockfile --filter @petshelf/api...

# Copy source needed to build shared-types and api
COPY packages/shared-types ./packages/shared-types
COPY apps/api ./apps/api

# Generate Prisma client
RUN if [ -f apps/api/prisma/schema.prisma ]; then \
      pnpm --filter @petshelf/api exec prisma generate; \
    fi

# Build workspace dependency + API
RUN pnpm --filter @petshelf/shared-types build && \
    pnpm --filter @petshelf/api build

# Deploy pruned production bundle for @petshelf/api
RUN pnpm --filter @petshelf/api deploy --prod --legacy /app/deploy

# --- Stage 2: Runtime ---
FROM node:22-slim AS runtime

ENV NODE_ENV=production
ENV PORT=4000

RUN apt-get update && apt-get install -y --no-install-recommends \
      openssl \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy pruned production bundle & compiled artifacts with non-root ownership
COPY --from=builder --chown=node:node /app/deploy ./
COPY --from=builder --chown=node:node /app/apps/api/dist ./dist
COPY --from=builder --chown=node:node /app/apps/api/prisma ./prisma
COPY --chown=node:node docker/api-entrypoint.sh ./api-entrypoint.sh
RUN chmod +x ./api-entrypoint.sh

USER node

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

STOPSIGNAL SIGTERM

CMD ["node", "dist/main.js"]
