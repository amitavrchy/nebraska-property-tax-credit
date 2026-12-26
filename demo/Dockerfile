# The whole app in one container, for a demo on a small server: database, API and website.
# Everything is made up and starts fresh each time. For real use, see docker-compose.yml.
#   docker build -f demo/Dockerfile -t demo . && docker run --rm -p 8080:8080 demo
FROM node:22-bookworm-slim AS api
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY backend .
RUN npm run build
# The seed as plain JavaScript, so the container does not need the build tools.
RUN npx tsc prisma/seed.ts --outDir seed --rootDir . --module commonjs --target ES2022 --experimentalDecorators --emitDecoratorMetadata --resolveJsonModule --skipLibCheck --types node,multer
RUN npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend .
ENV VITE_API_URL=
RUN npm run build

FROM postgres:17-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light gettext-base openssl && rm -rf /var/lib/apt/lists/*
COPY --from=api /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=api /app/node_modules ./node_modules
COPY --from=api /app/dist ./dist
COPY --from=api /app/seed ./seed
COPY --from=api /app/package.json ./
COPY --from=web /app/dist /usr/share/nginx/html
COPY frontend/nginx.conf /demo/frontend.conf
COPY demo/nginx.conf demo/start.sh /demo/
COPY backend/prisma/migrations /demo/migrations
RUN install -d -o postgres /srv/demo
USER postgres
ENV PGDATA=/srv/demo/db
# Empty tables are made here, so that a slow server has less to do at each start.
RUN initdb -U app -A trust >/dev/null \
 && printf "listen_addresses='127.0.0.1'\nunix_socket_directories='/tmp'\nshared_buffers=24MB\nmax_connections=15\nfsync=off\nfull_page_writes=off\nsynchronous_commit=off\n" >> $PGDATA/postgresql.conf \
 && pg_ctl start -w -s && createdb -h 127.0.0.1 -U app demo \
 && for f in /demo/migrations/*/migration.sql; do psql -h 127.0.0.1 -U app -d demo -q -v ON_ERROR_STOP=1 -f "$f" || exit 1; done \
 && pg_ctl stop -w -s
ENV PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=4s --start-period=120s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT []
CMD ["bash", "/demo/start.sh"]
