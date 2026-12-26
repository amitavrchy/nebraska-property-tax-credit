FROM node:22-slim AS base
# Prisma needs OpenSSL to talk to the database.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Everything, including the tools that build the app and run migrations.
FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM build AS trimmed
RUN npm prune --omit=dev --no-audit --no-fund

FROM base AS run
ENV NODE_ENV=production PORT=3001 FILE_DIR=/data/files
COPY --from=trimmed /app/node_modules ./node_modules
COPY --from=trimmed /app/dist ./dist
COPY package.json ./
RUN mkdir -p /data/files && chown -R node:node /data
USER node
VOLUME /data
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=4s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.js"]
