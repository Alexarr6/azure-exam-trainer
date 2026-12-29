FROM ghcr.io/astral-sh/uv:0.11.8@sha256:3b7b60a81d3c57ef471703e5c83fd4aaa33abcd403596fb22ab07db85ae91347 AS uv
FROM node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS web
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1 DATABASE_URL=file:/app/empty.db
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && corepack enable
COPY package.json pnpm-lock.yaml ./
COPY prisma/schema.prisma prisma/schema.prisma
RUN pnpm install --frozen-lockfile && pnpm db:generate \
    && touch /app/empty.db && pnpm exec prisma db push --skip-generate \
    && cp node_modules/.pnpm/@prisma+client*/node_modules/.prisma/client/libquery_engine-*.so.node /app/engine.so.node
COPY next.config.ts next-env.d.ts tsconfig.json eslint.config.mjs postcss.config.mjs ./
COPY app/ app/
COPY components/ components/
COPY lib/ lib/
RUN pnpm build

FROM python:3.12-slim-bookworm@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2 AS parser
WORKDIR /app/parser
COPY --from=uv /uv /usr/local/bin/uv
COPY parser/pyproject.toml parser/uv.lock ./
RUN uv sync --no-dev --frozen --no-install-project --no-cache --python /usr/local/bin/python3.12
COPY parser/bootstrap.py parser/regions.py parser/study.py ./
COPY parser/graphics/ graphics/
COPY parser/components/ components/
COPY parser/bases/ bases/
COPY parser/prompts/ prompts/
RUN chmod -R a+rX /app/parser

FROM python:3.12-slim-bookworm@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2 AS runtime
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 openssl tesseract-ocr-eng tesseract-ocr-spa \
    && rm -rf /var/lib/apt/lists/* && install -d -o 10001 -g 10001 -m 0700 /data
COPY --from=web /usr/local/bin/node /usr/local/bin/node
COPY --from=web /app/.next/standalone ./
COPY --from=web /app/.next/static .next/static
COPY --from=web /app/empty.db /app/engine.so.node ./
COPY --from=parser /app/parser ./parser
COPY --chmod=0444 deploy/submission.mjs ./submission.mjs
COPY --chmod=0444 deploy/server.mjs ./serve.mjs
RUN chmod -R a+rX /app/.next /app/node_modules && chmod a+r server.js empty.db engine.so.node package.json
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 DATABASE_URL=file:/data/study.db UPLOAD_DIR=/data/uploads \
    PYTHONDONTWRITEBYTECODE=1 PARSER_PYTHON=/app/parser/.venv/bin/python PRISMA_QUERY_ENGINE_LIBRARY=/app/engine.so.node \
    TESSDATA_PREFIX=/usr/share/tesseract-ocr/5/tessdata
ARG REVISION=local
LABEL org.opencontainers.image.title="Azure Trainer" org.opencontainers.image.version="0.4.0" org.opencontainers.image.revision=$REVISION
USER 10001:10001
RUN node --version && /app/parser/.venv/bin/python -B -c "import pymupdf; import sys; sys.path.insert(0,'parser'); import study; study.bootstrap_parser_pythonpath(); import parser_normalizer" \
    && test -r "$TESSDATA_PREFIX/eng.traineddata" && test -r "$TESSDATA_PREFIX/spa.traineddata"
EXPOSE 3000
HEALTHCHECK --interval=20s --timeout=6s --start-period=35s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:3001/',{method:'HEAD'}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "serve.mjs"]
