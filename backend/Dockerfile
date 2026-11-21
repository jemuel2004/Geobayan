# GeoBayan backend API - production image
# Build:  docker build -t geobayan-backend ./backend
# Run:    docker run -p 4000:4000 --env-file backend/.env geobayan-backend

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    PORT=4000
WORKDIR /app
RUN addgroup -S geobayan && adduser -S geobayan -G geobayan
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# SQL migrations are applied by `node dist/db/migrate.js` (or MIGRATE_ON_START=true)
COPY db ./db
USER geobayan
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health > /dev/null || exit 1
CMD ["node", "dist/server.js"]
