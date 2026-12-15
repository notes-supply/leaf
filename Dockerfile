# The game's pages, built from the three apps, the kit they share, the core
# rules the kit shares with Leaf (the live wire), the games' rules
# (packages/raid, packages/factory and packages/town, which the pages share with
# Leaf's play service), the raid's figures, which the raid's page and the
# town's draw (packages/figures), and the country's land and plan (packages/land,
# packages/country), which the Works' page opens, and the world's map (packages/world). Each build is plain files, so only
# /app/public goes on to the image, with the pages' guard (packages/kit/tools/build-pages.ts).
ARG LEAF_PREVIOUS=pages
FROM docker.io/oven/bun:1.4.5-slim AS pages

WORKDIR /app

COPY package.json bun.lock bunfig.toml tsconfig.base.json ./
COPY patches patches
COPY packages/kit/package.json packages/kit/
COPY packages/core/package.json packages/core/
COPY packages/raid/package.json packages/raid/
COPY packages/factory/package.json packages/factory/
COPY packages/town/package.json packages/town/
COPY packages/pulls/package.json packages/pulls/
COPY packages/critters/package.json packages/critters/
COPY packages/figures/package.json packages/figures/
COPY packages/land/package.json packages/land/
COPY packages/country/package.json packages/country/
COPY packages/world/package.json packages/world/
COPY apps/town/package.json apps/town/
COPY apps/works/package.json apps/works/
COPY apps/battler/package.json apps/battler/
ARG BUN_JSC_useStochasticMutatorScheduler
RUN bun install --frozen-lockfile --production

COPY packages/kit packages/kit
COPY packages/core packages/core
COPY packages/raid packages/raid
COPY packages/factory packages/factory
COPY packages/town packages/town
COPY packages/pulls packages/pulls
COPY packages/critters packages/critters
COPY packages/figures packages/figures
COPY packages/land packages/land
COPY packages/country packages/country
COPY packages/world packages/world
COPY apps/town apps/town
COPY apps/works apps/works
COPY apps/battler apps/battler
ARG LEAF_PAGE_BUILD
RUN bun packages/kit/tools/build-pages.ts /app/public
# The renderer of pulls' videos for Discord (apps/town/src/video), the Grove's own drawing code bundled with Skia's
# canvas for this platform, and the game's font, which it draws its words in.
RUN bun build apps/town/src/video/main.ts --target bun --outdir /app/render --external sharp \
      --external '@skia-canvas/darwin-*' --external '@skia-canvas/win32-*' \
      --external '@skia-canvas/linux-arm64-*' --external '@skia-canvas/linux-x64-musl' \
  && cp -r packages/kit/src/fonts /app/render/fonts \
  && find /app/render -exec touch -d @0 {} +

# A standalone build compares its pages to themselves. A release mounts
# only the last promoted public files and never runs the previous image.
FROM ${LEAF_PREVIOUS} AS previous
FROM pages AS site
RUN --mount=from=previous,source=/app/public,target=/previous \
    bun packages/kit/tools/keep-pages.ts /previous /app/public

# ffmpeg for the clips of pulls' videos (apps/town/src/video/render.ts), built with only what they use: raw pictures
# and sound in, scaled, H.264 (Debian's libx264) and AAC out, in MP4. Debian's own ffmpeg added 483 MB to the image.
FROM docker.io/oven/bun:1.4.5-slim AS ffmpeg

ARG FFMPEG=7.1.6
ARG FFMPEG_SHA256=d1406dea139dba8b99409d78222272fe25fe30cc5dad7e11c70874f45e4ed17f
RUN apt-get update \
  && apt-get install -y --no-install-recommends build-essential nasm pkg-config libx264-dev curl ca-certificates xz-utils \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /build
RUN curl -fsSLO "https://ffmpeg.org/releases/ffmpeg-${FFMPEG}.tar.xz" \
  && echo "${FFMPEG_SHA256}  ffmpeg-${FFMPEG}.tar.xz" | sha256sum -c - \
  && tar xf "ffmpeg-${FFMPEG}.tar.xz"
RUN cd "ffmpeg-${FFMPEG}" \
  && ./configure --prefix=/opt/ffmpeg --enable-gpl --enable-libx264 \
      --disable-everything --disable-autodetect --disable-network --disable-doc --disable-debug \
      --disable-ffplay --disable-ffprobe \
      --enable-protocol=file,pipe --enable-demuxer=rawvideo,pcm_s16le --enable-decoder=rawvideo,pcm_s16le \
      --enable-encoder=libx264,aac --enable-muxer=mp4 \
      --enable-filter=scale,format,aformat,aresample,anull,null,copy \
  && make -j"$(nproc)" \
  && make install

FROM docker.io/oven/bun:1.4.5-slim

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends libx264-164 \
  && rm -rf /var/lib/apt/lists/*
COPY --from=ffmpeg /opt/ffmpeg/bin/ffmpeg /usr/local/bin/ffmpeg

# Dependencies first, so a change to the source reuses this layer.
COPY package.json bun.lock bunfig.toml ./
COPY patches patches
COPY apps/api/package.json apps/api/
COPY packages/core/package.json packages/core/
COPY packages/raid/package.json packages/raid/
COPY packages/factory/package.json packages/factory/
COPY packages/town/package.json packages/town/
COPY packages/pulls/package.json packages/pulls/
COPY packages/critters/package.json packages/critters/
COPY packages/world/package.json packages/world/
COPY packages/land/package.json packages/land/
COPY packages/country/package.json packages/country/
ARG BUN_JSC_useStochasticMutatorScheduler
RUN bun install --frozen-lockfile --production

COPY apps/api apps/api
COPY packages/core packages/core
COPY packages/raid packages/raid
COPY packages/factory packages/factory
COPY packages/town packages/town
COPY packages/pulls packages/pulls
COPY packages/critters packages/critters
# The world's map: Leaf reads its sites from data/world.json as it starts, and while the world is open its ground and
# heights (data/ground.png, data/height.png), which a home's land is made from.
COPY packages/world packages/world
# A home's land maker (packages/country), which reads its grounds' numbers from packages/land (`ground.ts`).
COPY packages/land packages/land
COPY packages/country packages/country

# The database lives in /data, which production mounts as a volume. Creating
# it here, owned by the unprivileged user, makes a new volume writable.
RUN mkdir /data && chown bun:bun /data
COPY --from=pages /app/render /app/render
# Keep the pages in the final filesystem layer so a release can compare every server layer.
COPY --from=site /app/public /app/public
ENV DATABASE_PATH=/data/leaf.db PORT=3000 NODE_ENV=production PUBLIC_DIR=/app/public \
  LEAF_VIDEO_RENDERER=/app/render/main.js LEAF_VIDEO_FONTS=/app/render/fonts
USER bun
EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD ["bun", "-e", "const r = await fetch('http://127.0.0.1:3000/healthz'); process.exit(r.ok ? 0 : 1)"]

CMD ["bun", "apps/api/src/main.ts"]
