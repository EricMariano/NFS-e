# Build a partir da raiz do monorepo: docker build -f apps/web/Dockerfile .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/contratos/package.json packages/contratos/
RUN pnpm install --frozen-lockfile --filter @nfse/web
COPY packages/contratos packages/contratos
COPY apps/web apps/web
RUN pnpm --filter @nfse/web build

FROM nginx:1-alpine
# O contêiner nginx aplica envsubst em /etc/nginx/templates/*.template ao subir.
ENV COOKIE_SECURE=false
COPY apps/web/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
