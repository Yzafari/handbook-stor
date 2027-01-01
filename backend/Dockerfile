# syntax=docker/dockerfile:1

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --legacy-peer-deps

FROM node:22-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app

# Prisma needs OpenSSL at runtime; curl is used by the container healthcheck.
RUN apk add --no-cache openssl curl \
    && addgroup -S app && adduser -S app -G app

COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY src ./src
COPY scripts ./scripts

RUN npx prisma generate && chown -R app:app /app
USER app

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

# Apply pending migrations before serving, so any host that starts this image
# directly still gets its schema created on boot. docker-compose.yml passes the
# same command, so both paths behave identically.
CMD ["sh", "-c", "npx prisma db push --skip-generate && exec node src/server.js"]
