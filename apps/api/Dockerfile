# Build a partir da raiz do monorepo: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @nfse/api
COPY apps/api apps/api
RUN pnpm --filter @nfse/api build \
 && pnpm --filter @nfse/api deploy --legacy --prod /out \
 && cp -r apps/api/dist /out/dist \
 && rm -rf /out/drizzle && cp -r apps/api/drizzle /out/drizzle

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out /app
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
