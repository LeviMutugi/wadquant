# Wadquant local orchestration
# Usage: make dev | make db | make web | make worker | make test | make down

.PHONY: help dev db web worker test down install

ROOT := $(dir $(abspath $(lastword $(MAKEFILE_LIST))))

help:
	@echo "Wadquant targets:"
	@echo "  make install  - pnpm install + Python editable install"
	@echo "  make db       - start Postgres (docker compose)"
	@echo "  make web      - Next.js dev server"
	@echo "  make worker   - Python worker"
	@echo "  make dev      - db + web + worker (scripts/dev.sh)"
	@echo "  make test     - shared build + worker pytest"
	@echo "  make notebook - start Jupyter Notebook server for ACE research"
	@echo "  make down     - stop docker compose"

install:
	pnpm install
	cd apps/worker && python -m pip install -e ".[dev]"

db:
	docker compose up -d postgres
	@echo "Waiting for Postgres..."
	@sleep 3
	docker compose ps

web:
	pnpm dev

worker:
	cd apps/worker && python -m wadquant_worker run

dev:
	bash scripts/dev.sh

test:
	pnpm --filter @wadquant/shared build || true
	cd apps/worker && python -m pytest -q

notebook:
	python -m pip install -r requirements.txt
	python -m jupyter notebook --notebook-dir=.

down:
	docker compose down
