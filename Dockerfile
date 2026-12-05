# NOMAD: one container serves the API and the built Retro arcade app on port 8000.
# Build:  docker compose build --build-arg APP_COMMIT=$(git rev-parse --short HEAD)

FROM node:20-alpine AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG APP_COMMIT=""
ENV APP_COMMIT=$APP_COMMIT
RUN npm run build

FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DATA_DIR=/app/data
WORKDIR /app
# system time-zone data, so TZ=Europe/Ljubljana gives local times in backups and logs
RUN apt-get update && apt-get install -y --no-install-recommends tzdata && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api ./api
COPY core ./core
COPY ingestion ./ingestion
COPY scripts ./scripts
COPY --from=web /web/dist ./frontend/dist
VOLUME ["/app/data"]
EXPOSE 8000
CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]
