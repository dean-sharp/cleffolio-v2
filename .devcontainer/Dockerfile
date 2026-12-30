FROM mcr.microsoft.com/devcontainers/base:trixie@sha256:41ff7ce12ec45f2704f27a6e091831186ad922ec8112e6339425bfefdf5a70f9

# The app runs Poppler's `pdftoppm` for PDF pages.
RUN apt-get update \
  && apt-get install -y --no-install-recommends fontconfig poppler-utils \
  && rm -rf /var/lib/apt/lists/*

# Debian has no package for Bravura. Without it, music symbols in thumbnails come out as garbage.
ARG BRAVURA=https://raw.githubusercontent.com/steinbergmedia/bravura/37b194378b710cc40e406ab6c4b07608bb9548ae/redist
ADD --chmod=644 --checksum=sha256:cdf0f893ee1fdb64b7f6713d71ee0dcfc349c0ac01429a8e451b01a9e79f5f3b \
  ${BRAVURA}/otf/Bravura.otf /usr/local/share/fonts/bravura/
ADD --chmod=644 --checksum=sha256:c24929be7028026a65ee8894da1e3c36d2a4ccce0548d9ba8ba64509f46319ee \
  ${BRAVURA}/OFL.txt /usr/local/share/fonts/bravura/
RUN chmod 755 /usr/local/share/fonts/bravura && fc-cache -f

USER vscode
# Fails the build if the download below fails.
SHELL ["/bin/bash", "-o", "pipefail", "-c"]
ENV PNPM_HOME=/home/vscode/.local/share/pnpm
# Otherwise pnpm puts its store in the repository, because that is on another disk.
ENV pnpm_config_store_dir=/home/vscode/.local/share/pnpm/store
ENV PATH=$PNPM_HOME/bin:$PATH
# Only the major version matters. pnpm switches to the exact one that package.json pins, and
# downloads the pinned Node.js.
RUN curl -fsSL https://get.pnpm.io/install.sh | PNPM_VERSION=12 SHELL=/bin/bash bash
