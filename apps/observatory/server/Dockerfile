FROM python:3.12-alpine
RUN pip install --no-cache-dir "psycopg2-binary==2.9.10" "fastapi==0.115.6" "uvicorn==0.34.0"
COPY graph_api.py /app/graph_api.py
WORKDIR /app
EXPOSE 8010
CMD ["python", "graph_api.py"]
