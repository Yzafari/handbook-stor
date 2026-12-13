# syntax=docker/dockerfile:1

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine AS runner
# The proxy upstream is a container name inside compose and the API's public URL
# on a PaaS host. nginx.conf is a template: the official entrypoint runs envsubst
# over /etc/nginx/templates/*.template at container start. This default keeps the
# compose topology; the guard script repairs an empty or trailing-slash value
# before nginx reads the config, so the container always starts.
# Default for a host that does not set the variable (the current deployment).
# Compose sets BACKEND_ORIGIN=http://backend:3000; a PaaS host sets its public
# API origin. nginx.conf never contains a domain of its own.
ENV BACKEND_ORIGIN=https://handbook-stor.sakooapps.ir
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY docker-entrypoint.d/ /docker-entrypoint.d/
RUN chmod +x /docker-entrypoint.d/*.sh
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1
