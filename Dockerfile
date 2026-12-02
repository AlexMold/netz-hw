# Build stage: full deps, compile TypeScript.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
RUN npm run build

# Runtime stage: production deps only, compiled output, no source/tests.
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
# Migrations + dev seed are deliverables; the dev compose command runs them.
COPY db ./db
# Drop root: the runtime only reads dist and listens on a high port.
USER node
EXPOSE 3000
CMD ["node", "dist/src/server.js"]
