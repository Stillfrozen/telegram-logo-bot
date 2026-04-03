FROM node:20-slim

WORKDIR /app

# Install deps
COPY package*.json ./
RUN npm ci --omit=dev

# Build TypeScript
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm ci && npx tsc && npm prune --omit=dev

CMD ["node", "dist/index.js"]
