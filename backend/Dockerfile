# syntax=docker/dockerfile:1
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# Dependencies first, so code changes don't rebuild this layer. pip is removed afterwards:
# nothing needs it at runtime.
COPY pyproject.toml ./
RUN pip install --upgrade pip \
    && mkdir app && touch app/__init__.py && pip install . && rm -rf app \
    && pip uninstall -y pip

COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app

# Unprivileged user; /data/uploads is owned by it so a fresh volume there is writable.
RUN useradd --create-home --uid 10001 enlist \
    && mkdir -p /data/uploads && chown -R enlist:enlist /data
USER enlist

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8000/api/v1/health/live', timeout=2).status == 200 else 1)"

# Apply migrations, then serve.
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.asgi:app --host 0.0.0.0 --port 8000 --proxy-headers"]
