# Testing the Wadquant Worker

All commands assume:

```bash
cd apps/worker
python -m venv .venv
# Windows: .venv\Scripts\activate
# Unix:    source .venv/bin/activate
pip install -r requirements.txt
pip install -e .
```

Set `BRAIN_MOCK=1` unless you intentionally want live BRAIN calls.

---

## 1. Full test suite

```bash
pytest -q
pytest -q --cov=wadquant_brain --cov=wadquant_worker --cov-report=term-missing
```

Covers: hash cache, scoring distance-to-pass, rate-limit pacer, AST fingerprint, mock pipeline e2e.

---

## 2. Module-by-module

### Hash cache (`wadquant_brain.hash_cache`)

```bash
pytest tests/test_hash_cache.py -v
```

Manual check:

```python
from wadquant_brain.hash_cache import HashCache, config_sha256
from wadquant_brain.models import AlphaConfig

cfg = AlphaConfig(regular="rank(close)", decay=5)
h = config_sha256(cfg)
cache = HashCache("./data/hash_cache.db")
cache.put_config(cfg, alpha_id="demo", outcome="PASS", sharpe=1.4)
assert cache.get(h)["alpha_id"] == "demo"
```

### Rate-limit pacer (`wadquant_brain.rate_limit`)

```bash
pytest tests/test_rate_limit.py -v
```

Manual check:

```python
from wadquant_brain.rate_limit import RateLimitPacer
p = RateLimitPacer(floor=1)
p.update({"X-Ratelimit-Remaining": "2", "X-Ratelimit-Reset": "60"})
assert p.can_simulate(1).allowed
assert not p.can_simulate(2).allowed  # would leave remaining < floor
```

### AST fingerprint (`wadquant_brain.fingerprint`)

```bash
pytest tests/test_fingerprint.py -v
```

Manual check:

```python
from wadquant_brain.fingerprint import expression_fingerprint, structural_fingerprint
assert expression_fingerprint("rank(close)") != expression_fingerprint("rank(open)")
assert structural_fingerprint("rank(ts_delta(close,10))") == structural_fingerprint("rank(ts_delta(open,10))")
```

### Scoring / distance-to-pass (`wadquant_worker.pipeline.scoring`)

```bash
pytest tests/test_scoring.py -v
```

### BRAIN client + mock (`wadquant_brain.client` / `mock`)

```bash
pytest tests/test_mock_pipeline.py::test_mock_brain_simulate -v
pytest tests/test_mock_pipeline.py::test_mock_multi_simulate -v
pytest tests/test_mock_pipeline.py::test_persona_auth_flow -v
```

CLI:

```bash
set BRAIN_MOCK=1
python -m wadquant_worker auth
python -m wadquant_worker simulate "rank(close)" "force_pass_alpha"
```

### Monotone KB (`wadquant_worker.pipeline.kb`)

```bash
pytest tests/test_mock_pipeline.py::test_monotone_kb_never_repropose -v
pytest tests/test_mock_pipeline.py::test_kb_ingest_job -v
```

### Correlation gate (`wadquant_worker.pipeline.correlation`)

```python
from wadquant_worker.pipeline.correlation import pearson, CorrelationGate
from wadquant_worker.pipeline.generator import AlphaGenerator

assert abs(pearson([1,2,3,4], [1,2,3,4]) - 1.0) < 1e-9
gen = AlphaGenerator()
c = gen.generate_batch(1, include_llm=False)[0]
gate = CorrelationGate()
assert gate.register_local(c).allowed
gate.remember(c)
assert not gate.register_local(c).allowed
```

### Refine / soft-slope (`wadquant_worker.pipeline.refine`)

Exercised inside:

```bash
pytest tests/test_mock_pipeline.py::test_pipeline_run_e2e -v
```

### Pipeline engine e2e (mock)

```bash
pytest tests/test_mock_pipeline.py -v
```

CLI end-to-end:

```bash
set BRAIN_MOCK=1
set WORKER_STANDALONE=1
python -m wadquant_worker pipeline --batch-size 6 --no-submit
python -m wadquant_worker enqueue pipeline_run --payload "{\"batch_size\":5,\"refine\":true,\"submit\":false}"
python -m wadquant_worker run --once --standalone
python -m wadquant_worker jobs
```

### Standalone SQLite store

```bash
pytest tests/test_mock_pipeline.py::test_standalone_worker_loop -v
```

### Control-plane client (needs Next.js running)

With the web app on `:3000` and a valid `WORKER_TOKEN`:

```bash
set WORKER_STANDALONE=0
set WADQUANT_API_URL=http://localhost:3000
set WORKER_TOKEN=your-token
set BRAIN_MOCK=1
python -m wadquant_worker run --once
```

If lease returns empty, enqueue a job from the web UI (or keep using standalone).

### Live BRAIN (optional)

```bash
set BRAIN_MOCK=0
set BRAIN_EMAIL=you@email.com
set BRAIN_PASSWORD=...
python -m wadquant_worker auth
# If persona required, open persona_url in browser, then:
python -m wadquant_worker auth --resume-persona
python -m wadquant_worker simulate "rank(ts_delta(close, 10))"
```

Watch rate-limit headers: worker stops when `X-Ratelimit-Remaining <= BRAIN_RATE_LIMIT_FLOOR` (default 1).

### LLM propose (optional)

```bash
set OPENROUTER_API_KEY=sk-or-...
set OPENROUTER_MODEL=deepseek/deepseek-chat
python -m wadquant_worker pipeline --batch-size 5 --payload "{\"llm_count\":3}"
```

Or BYOK in job payload: `openrouter_api_key`, `llm_base_url`, `llm_model`.

---

## 3. Expected mock behaviors

| Expression cue | Behavior |
|---|---|
| contains `force_pass` | All checks PASS; submit succeeds |
| contains `force_fail` | Metrics FAIL |
| contains `syntax_error` | Simulation ERROR |
| email `*+persona@test.local` | Persona challenge in mock auth |

---

## 4. Troubleshooting

| Symptom | Fix |
|---|---|
| `No module named wadquant_worker` | `pip install -e .` from `apps/worker` |
| Auth fails without credentials | Set `BRAIN_MOCK=1` or provide `BRAIN_EMAIL`/`BRAIN_PASSWORD` |
| `persona required` | Open URL, then `auth --resume-persona` |
| No jobs in loop | `enqueue pipeline_run` (standalone) or create job in web app |
| Quota pause immediately | Raise mock daily limit or reset pacer; live: wait for `X-Ratelimit-Reset` |
