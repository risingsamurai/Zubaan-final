# Zubaan — single-origin production image (frontend + API + guest links + SSE)
# Build:  docker build -t zubaan .
# Run:    docker compose up --build -d   -> http://localhost:3000

# ---------- Stage 1: install all deps (incl. devDeps for build) ----------
FROM node:22-bookworm-slim AS deps
WORKDIR /app

# better-sqlite3 ships prebuilt binaries for linux-x64; keep toolchain as fallback
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci

# ---------- Stage 2: build shared -> server -> client ----------
FROM deps AS build
COPY tsconfig.base.json ./
COPY shared/ shared/
COPY server/ server/
COPY client/ client/
RUN npm run build

# ---------- Stage 3: runtime (prod deps only) ----------
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    ZUBAAN_DATA_DIR=/data \
    AUDIO_DIR=/data/audio

COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/client/dist client/dist

# Writable data dir (SQLite + recordings) — mounted as a named volume
RUN mkdir -p /data/audio && chown -R node:node /data /app
USER node
VOLUME ["/data"]

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:3000/api/config').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/dist/index.js"]
