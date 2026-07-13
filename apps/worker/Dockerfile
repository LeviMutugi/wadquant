FROM python:3.11-slim

WORKDIR /app

# Install build dependencies if needed
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    python3-dev \
    && rm -rf /var/lib/apt/lists/*

# Copy the Python project
COPY pyproject.toml requirements.txt ./
COPY wadquant_brain ./wadquant_brain
COPY wadquant_worker ./wadquant_worker

# Install dependencies and the worker package
RUN pip install --no-cache-dir -r requirements.txt
RUN pip install -e .

# Run the worker script
CMD ["wadquant-worker"]
