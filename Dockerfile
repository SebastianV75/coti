# syntax=docker/dockerfile:1
# Coti's image for the cloud (Coolify or another container hosting). It needs
# Postgres (DATABASE_URL): the migrations in drizzle/ are applied at startup.

FROM node:22-bookworm-slim AS base
WORKDIR /app
COPY package.json ./
# pnpm at the version pinned in "packageManager" (package.json). It is installed with npm
# because the pnpm package ships its binary as an optional dependency per platform.
RUN npm install -g --no-fund --no-audit "$(node -p 'require("./package.json").packageManager')"

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
# PostHog project key (it is public). It is written into the bundle; without it there is no analytics.
ARG NEXT_PUBLIC_POSTHOG_KEY=""
ENV NEXT_PUBLIC_POSTHOG_KEY=$NEXT_PUBLIC_POSTHOG_KEY
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    TZ=America/Mexico_City

# Next standalone server + static files.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
# Public files (the /nueva example: photo and voice note).
COPY --from=build /app/public ./public
# Database migrations (lib/db/migrate.ts reads them from <cwd>/drizzle).
COPY --from=build /app/drizzle ./drizzle
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
  && chown -R node:node /app

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# The entrypoint listens on every interface and drops to the "node" user.
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]
