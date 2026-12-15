# syntax=docker/dockerfile:1.7
# ============================================================================
# 月影物语 · 内容编辑器镜像
#   一次构建包含 map、dialogue、sprite、quest、data、achievement、cutscene 与 minigame 八个 Next.js 应用。
#   运行时可分别执行：
#     pnpm --filter @sylvie/map-editor start
#     pnpm --filter @sylvie/dialogue-editor start
#     pnpm --filter @sylvie/sprite-editor start
#     pnpm --filter @sylvie/quest-editor start
#     pnpm --filter @sylvie/data-editor start
#     pnpm --filter @sylvie/achievement-editor start
#     pnpm --filter @sylvie/cutscene-editor start
#     pnpm --filter @sylvie/minigame-editor start
#
# 构建参数用于内联编辑器之间的跳转地址（Next.js NEXT_PUBLIC_* 在构建时生效）。
# ============================================================================

FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat tzdata \
    && corepack enable \
    && corepack prepare pnpm@10.17.1 --activate
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS builder

ARG NEXT_PUBLIC_MAP_EDITOR_URL=http://localhost:5175
ARG NEXT_PUBLIC_DIALOGUE_EDITOR_URL=http://localhost:5176
ARG NEXT_PUBLIC_QUEST_EDITOR_URL=http://localhost:5178
ARG NEXT_PUBLIC_DATA_EDITOR_URL=http://localhost:5179
ARG NEXT_PUBLIC_ACHIEVEMENT_EDITOR_URL=http://localhost:5180
ARG NEXT_PUBLIC_CUTSCENE_EDITOR_URL=http://localhost:5181
ARG NEXT_PUBLIC_MINIGAME_EDITOR_URL=http://localhost:5182
ENV NEXT_PUBLIC_MAP_EDITOR_URL=$NEXT_PUBLIC_MAP_EDITOR_URL
ENV NEXT_PUBLIC_DIALOGUE_EDITOR_URL=$NEXT_PUBLIC_DIALOGUE_EDITOR_URL
ENV NEXT_PUBLIC_QUEST_EDITOR_URL=$NEXT_PUBLIC_QUEST_EDITOR_URL
ENV NEXT_PUBLIC_DATA_EDITOR_URL=$NEXT_PUBLIC_DATA_EDITOR_URL
ENV NEXT_PUBLIC_ACHIEVEMENT_EDITOR_URL=$NEXT_PUBLIC_ACHIEVEMENT_EDITOR_URL
ENV NEXT_PUBLIC_CUTSCENE_EDITOR_URL=$NEXT_PUBLIC_CUTSCENE_EDITOR_URL
ENV NEXT_PUBLIC_MINIGAME_EDITOR_URL=$NEXT_PUBLIC_MINIGAME_EDITOR_URL

# 只安装编辑器及其依赖；不安装 Electron 桌面端与游戏运行包。
COPY . .
RUN --mount=type=cache,id=sylvie-pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile \
      --filter @sylvie/map-editor... \
      --filter @sylvie/dialogue-editor... \
      --filter @sylvie/sprite-editor... \
      --filter @sylvie/quest-editor... \
      --filter @sylvie/data-editor... \
      --filter @sylvie/achievement-editor... \
      --filter @sylvie/cutscene-editor... \
      --filter @sylvie/minigame-editor...

RUN pnpm --filter @sylvie/map-editor build
RUN pnpm --filter @sylvie/dialogue-editor build
RUN pnpm --filter @sylvie/sprite-editor build
RUN pnpm --filter @sylvie/quest-editor build
RUN pnpm --filter @sylvie/data-editor build
RUN pnpm --filter @sylvie/achievement-editor build
RUN pnpm --filter @sylvie/cutscene-editor build
RUN pnpm --filter @sylvie/minigame-editor build

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

COPY --from=builder /app /app

EXPOSE 5175 5176 5177 5178 5179 5180 5181 5182
CMD ["pnpm", "--filter", "@sylvie/map-editor", "start"]
