FROM node:22-bookworm-slim AS client-build
WORKDIR /build/client
COPY client/package.json ./
RUN npm install
COPY client/ ./
COPY server/src/domain/ ../server/src/domain/
RUN npm run build

FROM node:22-bookworm-slim AS server-deps
WORKDIR /build/server
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY server/package.json ./
RUN npm install --omit=dev

FROM node:22-bookworm-slim AS production
ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/data/shopcoholic.db
WORKDIR /app
COPY --from=server-deps /build/server/node_modules ./server/node_modules
COPY server/ ./server/
COPY --from=client-build /build/client/dist ./client/dist
RUN mkdir -p /data && chown -R node:node /app /data
USER node
EXPOSE 3000
CMD ["node", "server/src/index.js"]
