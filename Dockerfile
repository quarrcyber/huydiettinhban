# Single-container production image (M3 §1.2 & M10): serves Fastify API + Socket.IO + Vite SPA
FROM node:22-alpine AS base
WORKDIR /app

# 1. Install workspace dependencies
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY packages/protocol/package.json packages/protocol/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci

# 2. Copy source & build web SPA
COPY tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
RUN npm run build

# 3. Runtime
ENV NODE_ENV=production
ENV PORT=3001
ENV HOST=0.0.0.0
ENV WEB_DIST_DIR=/app/apps/web/dist
EXPOSE 3001

CMD ["npm", "--workspace", "@ek/server", "run", "start"]
