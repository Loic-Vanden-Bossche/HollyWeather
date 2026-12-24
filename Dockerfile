FROM node:24.12.0-bookworm-slim AS workspace
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
COPY package.json yarn.lock .yarnrc.yml ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
COPY packages/shared/package.json packages/shared/

FROM workspace AS build
RUN yarn install --immutable
COPY tsconfig.base.json ./
COPY apps/backend/tsconfig.json apps/backend/
COPY apps/backend/src/ apps/backend/src/
COPY apps/frontend/next.config.ts apps/frontend/postcss.config.mjs apps/frontend/tsconfig.json apps/frontend/
COPY apps/frontend/app/ apps/frontend/app/
COPY apps/frontend/public/ apps/frontend/public/
COPY apps/frontend/src/ apps/frontend/src/
COPY packages/shared/tsconfig.json packages/shared/
COPY packages/shared/src/ packages/shared/src/
RUN yarn build

FROM workspace AS production-deps
RUN yarn workspaces focus @hollyweather/backend --production

FROM node:24.12.0-bookworm-slim
WORKDIR /app
COPY --from=production-deps /app/node_modules/ node_modules/
COPY --from=build /app/apps/backend/package.json apps/backend/
COPY --from=build /app/apps/backend/dist/ apps/backend/dist/
COPY --from=build /app/packages/shared/package.json packages/shared/
COPY --from=build /app/packages/shared/dist/ packages/shared/dist/
COPY --from=build /app/apps/frontend/out/ apps/frontend/out/
ENV NODE_ENV=production API_HOST=0.0.0.0 DATA_DIR=/data
USER node
EXPOSE 3000
CMD ["node", "apps/backend/dist/main.js"]
