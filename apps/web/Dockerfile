# =====================================================================
# Web 应用镜像（Next.js standalone）。构建上下文为仓库根目录：
#   docker build -f apps/web/Dockerfile \
#     --build-arg NEXT_PUBLIC_SUPABASE_URL=... --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
#     --build-arg NEXT_PUBLIC_CHATWOOT_URL=... --build-arg NEXT_PUBLIC_CHATWOOT_WEBSITE_TOKEN=... \
#     -t curtain-web .
# 注意：NEXT_PUBLIC_* 在构建时写入浏览器包，必须作为 build-arg 传入；
#       服务端密钥（SUPABASE_SERVICE_ROLE_KEY 等）只在运行时通过环境变量注入，绝不作为 build-arg。
# =====================================================================
FROM node:22-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /repo
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_CHATWOOT_URL
ARG NEXT_PUBLIC_CHATWOOT_WEBSITE_TOKEN
# 阶段 B 入口开关：不传或不是 true 时保持关闭（lib/stage/entry.ts）
ARG NEXT_PUBLIC_STAGE_B_OPEN
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /repo/node_modules ./node_modules
COPY . .
RUN npm run build -w apps/web && npm run check:secrets -w apps/web

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /repo/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=app:app /repo/apps/web/public ./apps/web/public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "apps/web/server.js"]
