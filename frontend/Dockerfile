FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Empty: the web app and the API share one address, and nginx passes /v1 on.
ENV VITE_API_URL=
RUN npm run build

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
ENV API_ADDRESS=api:3001
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=4s CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
