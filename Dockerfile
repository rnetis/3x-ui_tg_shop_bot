# ================================================================
# Dockerfile – Multi-stage production build
# ================================================================

# ── Stage 1: Builder ──────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci --frozen-lockfile

COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

RUN npm prune --production

# ── Stage 2: Runner ───────────────────────────────────────────
FROM node:20-alpine AS runner

RUN addgroup -g 1001 -S botuser && \
    adduser -u 1001 -S botuser -G botuser

WORKDIR /app

COPY --from=builder --chown=botuser:botuser /app/node_modules ./node_modules
COPY --from=builder --chown=botuser:botuser /app/dist ./dist
COPY --from=builder --chown=botuser:botuser /app/package.json ./

RUN mkdir -p /app/logs && chown botuser:botuser /app/logs

USER botuser

EXPOSE 3000

CMD ["node", "dist/index.js"]
