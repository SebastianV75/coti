# syntax=docker/dockerfile:1
# Imagen de Coti para la nube (Coolify u otro hosting de contenedores). Necesita
# Postgres (DATABASE_URL): las migraciones de drizzle/ se aplican al arrancar.
# No incluye modelos de Whisper: con GROQ_API_KEY no hacen falta, y sin ella
# se descargan bajo demanda a /data/.cache (conviene un volumen ahí).

FROM node:22-bookworm-slim AS base
WORKDIR /app
COPY package.json ./
# pnpm en la versión fija de "packageManager" (package.json). Se instala con npm
# porque el paquete de pnpm trae su binario como dependencia opcional por plataforma.
RUN npm install -g --no-fund --no-audit "$(node -p 'require("./package.json").packageManager')"

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
# Llave del proyecto de PostHog (es pública). Queda escrita en el bundle; sin ella no hay analítica.
ARG NEXT_PUBLIC_POSTHOG_KEY=""
ENV NEXT_PUBLIC_POSTHOG_KEY=$NEXT_PUBLIC_POSTHOG_KEY
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# Next no rastrea el binario nativo de Whisper local (onnxruntime-node se carga
# con require dinámico). Se copia aparte, solo con la plataforma de la imagen.
# Con pnpm no está en node_modules/ de la raíz: se toma su ruta real desde
# transformers, y se lleva también onnxruntime-common, su dependencia (en pnpm
# queda junto a él, en la misma carpeta node_modules de .pnpm). pnpm no
# corre su postinstall (pnpm-workspace.yaml), así que no baja CUDA/TensorRT; el
# rm de abajo queda por si acaso.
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

# Servidor standalone de Next + estáticos.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
# Archivos públicos (ejemplo de /nueva: foto y nota de voz).
COPY --from=build /app/public ./public
# Migraciones de la base (lib/db/migrate.ts las lee de <cwd>/drizzle).
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /ort/onnxruntime-node ./node_modules/onnxruntime-node
COPY --from=build /ort/onnxruntime-common ./node_modules/onnxruntime-common
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# Whisper local guarda sus modelos en <cwd>/.cache: se redirige al volumen.
RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
  && mkdir -p /data \
  && chown -R node:node /app /data \
  && ln -s /data/.cache /app/.cache

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# El entrypoint corrige permisos del volumen y baja al usuario "node".
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]
