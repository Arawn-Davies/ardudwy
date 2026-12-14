# A Linux desktop build of the native port, rendering in software (Mesa llvmpipe) under a virtual
# display: for building and checking without a screen (and without installing anything on the host).
FROM debian:bookworm
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential cmake git ca-certificates libsdl2-dev zlib1g-dev libgles2-mesa-dev libegl1-mesa-dev libgl1-mesa-dev \
      libgl1-mesa-dri xvfb xauth netpbm \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /work
