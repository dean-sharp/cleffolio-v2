# syntax=docker/dockerfile:1
# Build it from the repository's root: docker build -f docker/Dockerfile .

FROM ghcr.io/pnpm/pnpm:12.31.0@sha256:e995993dd0438c025b50b4aa23206755956c391793a3ee3ad84afe34e843a881 AS packages
WORKDIR /app
# Only these files decide what to download, so other changes don't repeat it.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch

FROM packages AS build
COPY . .
# alphaTab's newer sounds have a licence that CLAUDE.md doesn't allow. Nothing uses them, so they are
# removed: here for the web app and the list of licences, and below for the API.
RUN pnpm install --offline --frozen-lockfile \
  && rm node_modules/.pnpm/@coderline+alphatab@*/node_modules/@coderline/alphatab/dist/soundfont/default*
RUN pnpm build
RUN pnpm exec node tools/docker/licences.ts /THIRD-PARTY-LICENCES.txt
# The Node.js that package.json pins, which pnpm has downloaded.
RUN node="$(dirname "$(dirname "$(readlink -f node_modules/.bin/node)")")" \
  && mkdir /node \
  && cp "$node/bin/node" "$node/LICENSE" /node/

FROM packages AS api
COPY . .
RUN rm -rf node_modules \
  && pnpm install --offline --frozen-lockfile --prod --filter "@cleffolio/api..." \
  && rm node_modules/.pnpm/@coderline+alphatab@*/node_modules/@coderline/alphatab/dist/soundfont/default*

# Debian has no package for Bravura. Without it, music symbols in thumbnails come out as garbage.
# The same version as in .devcontainer/Dockerfile.
FROM scratch AS bravura
ARG BRAVURA=https://raw.githubusercontent.com/steinbergmedia/bravura/37b194378b710cc40e406ab6c4b07608bb9548ae/redist
ADD --checksum=sha256:cdf0f893ee1fdb64b7f6713d71ee0dcfc349c0ac01429a8e451b01a9e79f5f3b \
  ${BRAVURA}/otf/Bravura.otf /
ADD --checksum=sha256:c24929be7028026a65ee8894da1e3c36d2a4ccce0548d9ba8ba64509f46319ee \
  ${BRAVURA}/OFL.txt /

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
COPY docker/fonts.conf /etc/fonts/local.conf

# - Poppler's `pdftoppm` draws PDF pages.
# - Liberation stands in for Arial, Georgia and Times, which the score engines ask for. Without a text
#   font, thumbnails have no titles, and tabs have no fret numbers.
# - Node.js needs libatomic1.
# - tini passes on the signal to stop, which Node.js ignores when it is the first process.
RUN --mount=from=bravura,target=/bravura \
  apt-get update \
  && apt-get install -y --no-install-recommends \
    fontconfig fonts-liberation libatomic1 poppler-utils tini \
  && rm -rf /var/lib/apt/lists/* \
  && install -D --mode=644 --target-directory=/usr/local/share/fonts/bravura /bravura/*

# A new volume takes its owner from the folder in the image, so the app can write to it.
RUN useradd --uid 1000 --no-create-home --shell /usr/sbin/nologin cleffolio \
  && install --directory --owner=cleffolio --group=cleffolio /data

COPY --from=build /node/node /usr/local/bin/node
COPY --from=build /node/LICENSE /usr/local/share/doc/node/LICENSE
WORKDIR /app
COPY LICENSE ./
COPY --from=build /THIRD-PARTY-LICENCES.txt ./
COPY --from=api /app/node_modules ./node_modules
COPY --from=api /app/packages/contracts ./packages/contracts
COPY --from=api /app/packages/db ./packages/db
COPY --from=api /app/apps/api ./apps/api
COPY --from=build /app/apps/api/public ./apps/api/public

# Where fontconfig keeps its list of fonts. The user has no home folder for it, and `sharp` has its own
# version of fontconfig, which can't use a list made while building.
ENV XDG_CACHE_HOME=/tmp/cache
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data
USER cleffolio
VOLUME /data
EXPOSE 3000
# The app has its own time limit for each of its two checks, 3 seconds.
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --start-interval=2s \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/health/ready`).then(({ ok }) => process.exit(ok ? 0 : 1))"]
ENTRYPOINT ["tini", "--"]
CMD ["node", "apps/api/src/main.ts"]
