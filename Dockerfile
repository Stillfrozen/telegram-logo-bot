FROM node:20-slim

WORKDIR /app

# Install deps
COPY package*.json ./
RUN npm ci --omit=dev

# Build TypeScript
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm ci && npx tsc && npm prune --omit=dev

# Copy flag assets to dist (tsc doesn't copy non-TS files)
RUN cp -r src/flags dist/flags

CMD ["node", "dist/index.js"]
