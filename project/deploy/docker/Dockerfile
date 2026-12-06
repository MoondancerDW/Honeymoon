FROM node:24-bookworm-slim

WORKDIR /opt/honeymoon
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --fund=false
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends tzdata \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
WORKDIR /app
USER node
EXPOSE 4173
CMD ["node", "/app/deploy/docker/run.mjs"]
