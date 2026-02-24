FROM node:22-alpine AS base

# Install build dependencies for native modules (node-pty) and OpenSSL for Prisma
RUN apk add --no-cache python3 make g++ linux-headers openssl openssl-dev

WORKDIR /app

# Copy prisma schema
COPY prisma/schema.prisma ./prisma/schema.prisma

# Copy shared package (referenced via tsconfig paths)
COPY packages/shared/ ./packages/shared/

# Copy API package files and install dependencies
COPY apps/api/package.json apps/api/package-lock.json* ./apps/api/
WORKDIR /app/apps/api
RUN npm install

# Generate Prisma client with correct binary target
RUN npx prisma generate --schema=../../prisma/schema.prisma

# Copy API source
COPY apps/api/ ./

# Build
RUN npm run build

# Production stage
FROM node:22-alpine AS production

# Prisma needs OpenSSL at runtime
RUN apk add --no-cache openssl

WORKDIR /app

COPY --from=base /app/apps/api/dist ./dist
COPY --from=base /app/apps/api/node_modules ./node_modules
COPY --from=base /app/apps/api/package.json ./
COPY --from=base /app/packages/shared ./packages/shared

EXPOSE 3000

CMD ["node", "dist/main"]
