FROM node:22-bookworm-slim AS builder
WORKDIR /app

RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 make g++ && \
    rm -rf /var/lib/apt/lists/*

COPY package.json tsconfig.json ./
RUN npm install --no-audit --no-fund

COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS runner
WORKDIR /app

RUN apt-get update && \
    apt-get install -y --no-install-recommends ffmpeg ca-certificates fontconfig fonts-dejavu-core fonts-liberation && \
    rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    MALLOC_ARENA_MAX=2 \
    NODE_OPTIONS="--max-old-space-size=512"

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY supabase/prod-ca-2021.crt ./supabase/prod-ca-2021.crt

RUN mkdir -p /app/sessions /app/temp /app/.cache && chown -R node:node /app

USER node
CMD ["node", "dist/index.js"]
