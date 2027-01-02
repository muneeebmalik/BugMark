FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
ENV BUGMARK_DB_PATH=/data/bugmark.db
# Production mode makes the API refuse to start without a real
# BUGMARK_SECRET (>=32 chars) instead of signing tokens with a dev secret.
ENV BUGMARK_ENV=production
RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
