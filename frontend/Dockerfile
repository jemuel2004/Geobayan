# GeoBayan frontend (Next.js) - production image
#
# NEXT_PUBLIC_* values are compiled into the browser bundle, so they are
# build arguments:
#   docker build -t geobayan-frontend \
#     --build-arg NEXT_PUBLIC_API_URL=https://api.your-lgu.gov.ph ./frontend
# API_PROXY_URL: where this server forwards /api when it reaches the backend
# under another name than browsers do (docker-compose: http://backend:4000).

FROM node:24-alpine AS build
WORKDIR /app
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ARG API_PROXY_URL=
ARG NEXT_PUBLIC_MAP_STYLE_URL=
ARG NEXT_PUBLIC_RASTER_TILES_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png
ARG NEXT_PUBLIC_RASTER_ATTRIBUTION="© OpenStreetMap contributors"
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    API_PROXY_URL=$API_PROXY_URL \
    NEXT_PUBLIC_MAP_STYLE_URL=$NEXT_PUBLIC_MAP_STYLE_URL \
    NEXT_PUBLIC_RASTER_TILES_URL=$NEXT_PUBLIC_RASTER_TILES_URL \
    NEXT_PUBLIC_RASTER_ATTRIBUTION=$NEXT_PUBLIC_RASTER_ATTRIBUTION \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT=standalone
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
RUN addgroup -S nextjs && adduser -S nextjs -G nextjs
COPY --from=build /app/public ./public
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
