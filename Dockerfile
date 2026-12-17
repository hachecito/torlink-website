# One image, three roles (api / files / web); docker-compose picks the command.
FROM node:22-slim AS build
RUN corepack enable
WORKDIR /app

# torlink itself. Scripts stay off: the WebRTC native module is optional and
# torlink falls back to TCP/uTP peers without it.
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY tsconfig.json tsup.config.ts ./
COPY src ./src
COPY scripts ./scripts
RUN pnpm build && pnpm prune --prod --ignore-scripts

# the web UI
WORKDIR /app/web
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY web/astro.config.mjs web/tsconfig.json ./
COPY web/public ./public
COPY web/src ./src
RUN pnpm build && pnpm prune --prod --ignore-scripts

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/web/package.json ./web/package.json
COPY --from=build /app/web/node_modules ./web/node_modules
COPY --from=build /app/web/dist ./web/dist
RUN mkdir -p /downloads /state && chown -R node:node /downloads /state
USER node
ENV TORLINK_STATE_DIR=/state TORLINK_NO_UPDATE_CHECK=1 TORLINK_BIN=/app/dist/cli.cjs
EXPOSE 8787
CMD ["node", "web/dist/server/entry.mjs"]
