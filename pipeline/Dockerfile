FROM ghcr.io/osgeo/gdal:ubuntu-small-3.9.2
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3-numpy python3-pytest python3-pyosmium \
 && rm -rf /var/lib/apt/lists/*
ENV PYTHONPATH=/work/pipeline PYTHONDONTWRITEBYTECODE=1
WORKDIR /work
