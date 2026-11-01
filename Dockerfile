# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS tools
COPY tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
COPY database ./database
COPY fixtures ./fixtures
RUN mkdir -p /app/.local-data && chown node:node /app/.local-data
USER node
CMD ["node", "scripts/container-init.mjs"]

FROM dependencies AS builder
COPY next.config.ts tsconfig.json ./
COPY src ./src
RUN npm run build -- --webpack

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=4000
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 4000
CMD ["node", "server.js"]
