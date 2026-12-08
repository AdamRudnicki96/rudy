FROM --platform=$BUILDPLATFORM node:26.13.1-bookworm-slim AS builder
ARG TARGETARCH

RUN npm install -g pnpm@12.14.0

WORKDIR /src
COPY . .

RUN pnpm install --frozen-lockfile --ignore-scripts --filter . --filter t3... --filter @t3tools/web... --filter @t3tools/scripts... \
  || pnpm install --frozen-lockfile --ignore-scripts

RUN T3CODE_WEB_SOURCEMAP=0 pnpm --filter @t3tools/web build \
  && PATH="/src/node_modules/.bin:/src/apps/server/node_modules/.bin:$PATH" node apps/server/scripts/cli.ts build \
  && test -f /src/apps/server/dist/bin.mjs \
  && test -f /src/apps/server/dist/claude-history-worker.mjs \
  && test -f /src/apps/server/dist/client/index.html \
  && mkdir -p /out \
  && cp -R /src/apps/server/dist /out/dist

RUN node scripts/stage-server-runtime-deps.ts --out /out/stage-deps --arch "${TARGETARCH:-x64}"

FROM node:26.13.1-bookworm-slim AS runtime-deps
ARG TARGETARCH

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@12.14.0

WORKDIR /stage-deps
COPY --from=builder /out/stage-deps ./

RUN pnpm install --prod --no-frozen-lockfile

RUN NODE_ARCH="$(case "${TARGETARCH:-amd64}" in amd64) echo x64 ;; *) echo "${TARGETARCH}" ;; esac)" \
  && if [ -d /stage-deps/node_modules/node-pty/prebuilds ]; then \
       for dir in /stage-deps/node_modules/node-pty/prebuilds/*; do \
         [ "$(basename "$dir")" = "linux-${NODE_ARCH}" ] || rm -rf "$dir"; \
       done; \
     fi \
  && rm -rf /stage-deps/node_modules/.pnpm \
            /stage-deps/node_modules/.modules.yaml \
            /stage-deps/node_modules/.pnpm-workspace-state-v1.json \
            /stage-deps/node_modules/.bin \
  && find /stage-deps/node_modules -type d -name .bin -prune -exec rm -rf {} +

FROM node:26.13.1-bookworm-slim AS runtime

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git curl libatomic1 tini gh jq procps python3 ripgrep unzip zstd \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd -g 10001 rudy \
  && useradd -u 10001 -g 10001 -m -d /home/rudy -s /bin/bash rudy \
  && mkdir -p /app /data/rudy/.local/bin \
  && chown -R 10001:10001 /data/rudy

COPY --from=builder /out/dist /app/dist
COPY --from=runtime-deps /stage-deps/node_modules /app/node_modules

RUN printf '{"name":"t3","type":"module"}\n' > /app/package.json \
  && printf '#!/bin/sh\nexec node /app/dist/bin.mjs "$@"\n' > /usr/local/bin/t3 \
  && chmod 0755 /usr/local/bin/t3

ENV NODE_ENV=production \
    HOME=/data/rudy \
    T3CODE_HOME=/data/rudy \
    T3CODE_HOST=0.0.0.0 \
    T3CODE_PORT=3773 \
    T3CODE_NO_BROWSER=true \
    NPM_CONFIG_PREFIX=/data/rudy/.local \
    PATH=/data/rudy/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

USER 10001:10001
WORKDIR /data/rudy
EXPOSE 3773

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3773/.well-known/t3/environment >/dev/null || exit 1

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["t3", "serve", "--host", "0.0.0.0", "--port", "3773", "--no-browser"]
