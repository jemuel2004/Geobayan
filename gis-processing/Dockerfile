# GeoBayan GIS processing (Python + GeoPandas) - batch jobs, not a server.
# Build:  docker build -t geobayan-etl ./gis-processing
# Run:    docker run --rm -e DATABASE_URL=... -v ./gis-processing/data:/app/data geobayan-etl osm-pipeline --bbox ...

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
COPY requirements.txt requirements-pbf.txt ./
RUN pip install -r requirements-pbf.txt
COPY config ./config
COPY geobayan_etl ./geobayan_etl
RUN useradd --create-home etl && mkdir -p data/raw data/processed data/reports && chown -R etl data
USER etl
ENTRYPOINT ["python", "-m", "geobayan_etl"]
CMD ["--help"]
