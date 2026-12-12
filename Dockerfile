# syntax=docker/dockerfile:1
# Imagen de Coti para la nube (Railway u otro contenedor con volumen).
# No incluye modelos de Whisper: con GROQ_API_KEY no hacen falta, y sin ella
# se descargan bajo demanda a /data/.cache (dentro del volumen).

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Next no rastrea el binario nativo de Whisper local (onnxruntime-node se carga
# con require dinámico). Se copia aparte, solo con la plataforma de la imagen y
# sin las librerías de GPU (CUDA/TensorRT), que pesan ~250 MB y no se usan.
RUN ARCH="$(node -p process.arch)" \
  && mkdir -p /ort \
  && cp -r node_modules/onnxruntime-node /ort/onnxruntime-node \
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
COPY --from=build /ort/onnxruntime-node ./node_modules/onnxruntime-node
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
