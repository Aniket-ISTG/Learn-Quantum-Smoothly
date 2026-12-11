# Stages: base -> test -> runtime. runtime is last, so a plain `docker build` gives it.
FROM python:3.11-slim AS base

ARG WITH_QBRAID=0

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends bubblewrap \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --uid 10001 --create-home --shell /usr/sbin/nologin runner

WORKDIR /app

COPY requirements.txt requirements-qbraid.txt ./

RUN pip install -r requirements.txt \
    && if [ "$WITH_QBRAID" = "1" ]; then pip install -r requirements-qbraid.txt; fi

COPY *.py ./

USER runner

FROM base AS test

COPY requirements-dev.txt ./

USER root
RUN pip install -r requirements-dev.txt
USER runner

COPY tests ./tests

CMD ["python", "-m", "pytest", "-q", "tests"]

FROM base AS runtime

EXPOSE 10000

CMD ["uvicorn", "executor:app", "--host", "0.0.0.0", "--port", "10000"]
