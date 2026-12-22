# syntax=docker/dockerfile:1
# Coti's image for the cloud (Coolify or another container hosting). It needs
# Postgres (DATABASE_URL): the migrations in drizzle/ are applied at startup.
# It does not include Whisper models: with GROQ_API_KEY they are not needed, and without it
# they are downloaded on demand to /data/.cache (a volume there is advisable).

FROM node:22-bookworm-slim AS base
WORKDIR /app
COPY package.json ./
# pnpm at the version pinned in "packageManager" (package.json). It is installed with npm
# because the pnpm package ships its binary as an optional dependency per platform.
RUN npm install -g --no-fund --no-audit "$(node -p 'require("./package.json").packageManager')"

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
# The patch pnpm applies to Next (see pnpm-workspace.yaml).
COPY patches ./patches
RUN pnpm install --frozen-lockfile

FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
# PostHog project key (it is public). It is written into the bundle; without it there is no analytics.
ARG NEXT_PUBLIC_POSTHOG_KEY=""
ENV NEXT_PUBLIC_POSTHOG_KEY=$NEXT_PUBLIC_POSTHOG_KEY
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# Next does not trace the native binary of local Whisper (onnxruntime-node is loaded
# with a dynamic require). It is copied separately, only for the image's platform.
# With pnpm it is not in the root node_modules/: its real path is resolved from
# transformers, and onnxruntime-common, its dependency, is taken too (in pnpm
# it sits next to it, in the same node_modules folder of .pnpm). pnpm does not
# run its postinstall (pnpm-workspace.yaml), so CUDA/TensorRT are not downloaded; the
# rm below stays just in case.
RUN ARCH="$(node -p process.arch)" \
  && ORT="$(node -p "path.dirname(require.resolve('onnxruntime-node/package.json', { paths: [require.resolve('@huggingface/transformers')] }))")" \
  && ORT_COMMON="$(dirname "$ORT")/onnxruntime-common" \
  && mkdir -p /ort \
  && cp -rL "$ORT" /ort/onnxruntime-node \
  && cp -rL "$ORT_COMMON" /ort/onnxruntime-common \
  && cd /ort/onnxruntime-node/bin/napi-v6 \
  && find . -mindepth 2 -maxdepth 2 ! -path "./linux/$ARCH" -exec rm -rf {} + \
  && rm -f linux/*/libonnxruntime_providers_cuda.so linux/*/libonnxruntime_providers_tensorrt.so

FROM node:22-bookworm-slim AS runner
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    COTI_DATA_DIR=/data \
    TZ=America/Mexico_City

# Next standalone server + static files.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
# Public files (the /nueva example: photo and voice note).
COPY --from=build /app/public ./public
# Database migrations (lib/db/migrate.ts reads them from <cwd>/drizzle).
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /ort/onnxruntime-node ./node_modules/onnxruntime-node
COPY --from=build /ort/onnxruntime-common ./node_modules/onnxruntime-common
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# Local Whisper stores its models in <cwd>/.cache: it is redirected to the volume.
RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
  && mkdir -p /data \
  && chown -R node:node /app /data \
  && ln -s /data/.cache /app/.cache

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# The entrypoint fixes the volume's permissions and drops to the "node" user.
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]
