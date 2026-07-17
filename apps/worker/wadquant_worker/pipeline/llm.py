"""OpenAI-compatible LLM client via OpenRouter (BYOK from job payload).

Generation is treated as a first-class, observable pipeline step: every call
returns a typed LLMCallResult (never a bare list swallowed on failure), and
transient errors are retried with backoff while auth/config errors fail fast
with an actionable message instead of being silently absorbed.
"""

from __future__ import annotations

import json
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any

import httpx
from tenacity import Retrying, retry_if_exception_type, stop_after_attempt, wait_exponential_jitter

logger = logging.getLogger(__name__)

# Errors worth retrying: network hiccups, timeouts, and server-side/rate-limit
# HTTP statuses. Everything else (401/403/400/404 etc.) is a config problem
# that will not fix itself on retry, so we fail fast with a clear message.
_RETRYABLE_STATUS = {408, 409, 429, 500, 502, 503, 504}
_RETRYABLE_EXCEPTIONS = (httpx.HTTPStatusError, httpx.TimeoutException, httpx.ConnectError, httpx.TransportError)


@dataclass
class LlmCandidate:
    """One proposed alpha. Either a single expression, or a multi-strand
    composite (multiple sub-signals + a combiner) that the generator will
    assemble into one FASTEXPR string."""

    expression: str | None = None
    strands: list[dict[str, str]] = field(default_factory=list)  # [{"expr":..., "rationale":...}]
    weights: list[float] | None = None
    combiner: str = "rank_sum"  # rank_sum | zscore_sum | raw_sum
    rationale: str = ""


@dataclass
class LLMCallResult:
    """Typed, always-populated result of one propose_batch() call — this is
    what powers the "is the LLM actually running" telemetry surfaced to the
    UI. Nothing about a call is ever silently dropped."""

    ok: bool
    candidates: list[LlmCandidate] = field(default_factory=list)
    raw_text: str = ""
    error: str | None = None
    error_type: str | None = None  # "auth" | "transient" | "parse" | "empty" | None
    latency_ms: float = 0.0
    attempts: int = 0
    model: str = ""
    provider_base_url: str = ""
    requested: int = 0

    @property
    def expressions(self) -> list[str]:
        """Flat plain-expression view for callers that don't care about strands."""
        return [c.expression for c in self.candidates if c.expression]

    def to_meta(self) -> dict[str, Any]:
        """Compact, JSON-safe summary for progress/telemetry events."""
        return {
            "ok": self.ok,
            "candidateCount": len(self.candidates),
            "multiStrandCount": sum(1 for c in self.candidates if len(c.strands) >= 2),
            "error": self.error,
            "errorType": self.error_type,
            "latencyMs": round(self.latency_ms, 1),
            "attempts": self.attempts,
            "model": self.model,
            "providerBaseUrl": self.provider_base_url,
            "requested": self.requested,
        }


class LLMConfigError(Exception):
    """Raised for non-retryable LLM configuration/auth failures."""


class LLMClient:
    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = "https://openrouter.ai/api/v1",
        model: str = "deepseek/deepseek-chat",
        timeout: float = 60.0,
        max_retries: int = 3,
        retry_base_delay: float = 1.0,
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout
        self.max_retries = max(1, max_retries)
        self.retry_base_delay = retry_base_delay

    @classmethod
    def from_payload_or_env(
        cls,
        payload: dict[str, Any] | None,
        *,
        env_key: str = "",
        env_base: str = "https://openrouter.ai/api/v1",
        env_model: str = "deepseek/deepseek-chat",
        max_retries: int = 3,
    ) -> LLMClient | None:
        payload = payload or {}
        # BYOK from job payload takes precedence
        key = (
            payload.get("openrouter_api_key")
            or payload.get("llm_api_key")
            or payload.get("api_key")
            or env_key
        )
        if not key:
            return None
        base = payload.get("llm_base_url") or payload.get("openrouter_base_url") or env_base
        model = payload.get("llm_model") or payload.get("openrouter_model") or env_model
        return cls(str(key), base_url=str(base), model=str(model), max_retries=max_retries)

    # ------------------------------------------------------------- public
    def propose_alphas(
        self,
        *,
        n: int = 5,
        region: str = "USA",
        fields: list[str] | None = None,
        feedback: str | None = None,
        knowledge_context: str | None = None,
        system_prompt: str | None = None,
        user_prompt_template: str | None = None,
    ) -> list[str]:
        """Back-compat plain-expression interface. Prefer propose_batch()
        for anything that needs to know whether the call actually
        succeeded — this swallows errors into an empty list like before."""
        result = self.propose_batch(
            n=n,
            region=region,
            fields=fields,
            feedback=feedback,
            system_prompt=system_prompt,
            user_prompt_template=user_prompt_template,
            multi_strand=False,
        )
        return result.expressions

    def propose_batch(
        self,
        *,
        n: int = 5,
        region: str = "USA",
        fields: list[str] | None = None,
        feedback: str | None = None,
        system_prompt: str | None = None,
        user_prompt_template: str | None = None,
        multi_strand: bool = True,
    ) -> LLMCallResult:
        """Propose a batch of alphas with full observability. Retries
        transient failures with backoff; raises LLMConfigError immediately
        on auth/config problems so callers can surface a clear message
        instead of guessing why nothing came back."""
        fields = fields or ["close", "volume", "vwap", "returns"]
        system = system_prompt or _default_system_prompt(multi_strand)
        user = _build_user_prompt(
            user_prompt_template, n=n, region=region, fields=fields, feedback=feedback, multi_strand=multi_strand
        )

        start = time.monotonic()
        retrying = Retrying(
            stop=stop_after_attempt(self.max_retries),
            wait=wait_exponential_jitter(initial=self.retry_base_delay, max=20.0),
            retry=retry_if_exception_type(_RETRYABLE_EXCEPTIONS),
            reraise=True,
            before_sleep=lambda state: logger.warning(
                "LLM call attempt %d/%d failed, retrying: %s",
                state.attempt_number, self.max_retries, state.outcome.exception() if state.outcome else None,
            ),
        )

        system = system_prompt or (
            "You are a quantitative researcher writing WorldQuant BRAIN FASTEXPR alphas. "
            "Return ONLY a JSON array of expression strings. No markdown."
        )

        # Defensive cap — the web app already bounds this, but the worker never
        # trusts an upstream size guarantee for text going into a prompt.
        if knowledge_context and len(knowledge_context) > 12_000:
            knowledge_context = knowledge_context[:12_000]

        if user_prompt_template:
            user = user_prompt_template
            user = user.replace("{n}", str(n))
            user = user.replace("{region}", str(region))
            user = user.replace("{fields}", ", ".join(fields[:20]))
            user = user.replace("{feedback}", feedback or "")
            if "{knowledge}" in user:
                user = user.replace("{knowledge}", knowledge_context or "")
            elif knowledge_context:
                # Custom templates predating this feature (or ones that never added the
                # placeholder) still get the knowledge base — the toggle must always work.
                user += (
                    "\n\nReference knowledge base (user-uploaded context — use as domain "
                    f"grounding, do not copy verbatim):\n{knowledge_context}"
                )
        else:
            user = (
                f"Propose {n} diverse REGULAR FASTEXPR alpha expressions for region={region}. "
                f"Prefer fields from: {', '.join(fields[:20])}. "
                "Use operators like ts_delta, ts_rank, ts_zscore, group_rank, rank. "
            )
            if feedback:
                user += f" Feedback from prior fails: {feedback[:500]}"
            if knowledge_context:
                user += (
                    "\n\nReference knowledge base (user-uploaded context — use as domain "
                    f"grounding, do not copy verbatim):\n{knowledge_context}"
                )

        try:
            content = retrying(self._chat_classified, system, user)
        except LLMConfigError:
            raise
        except _RETRYABLE_EXCEPTIONS as e:
            latency_ms = (time.monotonic() - start) * 1000
            return LLMCallResult(
                ok=False,
                error=f"LLM call failed after {retrying.statistics.get('attempt_number', self.max_retries)} attempt(s): {e}",
                error_type="transient",
                latency_ms=latency_ms,
                attempts=int(retrying.statistics.get("attempt_number", self.max_retries)),
                model=self.model,
                provider_base_url=self.base_url,
                requested=n,
            )
        except Exception as e:
            # Unexpected shape (e.g. missing choices[0].message) — not
            # retryable, but also not a reason to pretend nothing happened.
            latency_ms = (time.monotonic() - start) * 1000
            return LLMCallResult(
                ok=False,
                error=f"{type(e).__name__}: {e}",
                error_type="parse",
                latency_ms=latency_ms,
                attempts=int(retrying.statistics.get("attempt_number", 1)),
                model=self.model,
                provider_base_url=self.base_url,
                requested=n,
            )

        latency_ms = (time.monotonic() - start) * 1000
        attempts = int(retrying.statistics.get("attempt_number", 1))
        candidates = _parse_candidates(content)
        if not candidates:
            return LLMCallResult(
                ok=False,
                raw_text=content[:2000],
                error="LLM returned no parseable alpha expressions",
                error_type="empty",
                latency_ms=latency_ms,
                attempts=attempts,
                model=self.model,
                provider_base_url=self.base_url,
                requested=n,
            )
        return LLMCallResult(
            ok=True,
            candidates=candidates,
            raw_text=content[:2000],
            latency_ms=latency_ms,
            attempts=attempts,
            model=self.model,
            provider_base_url=self.base_url,
            requested=n,
        )

    def _chat_classified(self, system: str, user: str) -> str:
        """_chat(), but non-retryable HTTP failures (auth/bad request) raise
        LLMConfigError immediately instead of burning retry attempts."""
        try:
            return self._chat(system, user)
        except httpx.HTTPStatusError as e:
            status = e.response.status_code if e.response is not None else 0
            if status in (401, 403):
                raise LLMConfigError(
                    f"LLM provider rejected credentials (HTTP {status}) for model '{self.model}'. "
                    "Check the API key configured for this provider."
                ) from e
            if status not in _RETRYABLE_STATUS:
                raise LLMConfigError(
                    f"LLM request failed with non-retryable HTTP {status}: {e}"
                ) from e
            raise

    # ------------------------------------------------------------ transport
    def _chat(self, system: str, user: str) -> str:
        # Check if the endpoint is Anthropic's direct API
        is_anthropic = "api.anthropic.com" in self.base_url or "anthropic" in self.model.lower() and "openrouter" not in self.base_url

        if is_anthropic:
            url = f"{self.base_url}/v1/messages"
            headers = {
                "x-api-key": self.api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            }
            body = {
                "model": self.model,
                "messages": [
                    {"role": "user", "content": user}
                ],
                "max_tokens": 4096,
            }
            if system:
                body["system"] = system

            # Claude 3.7 Sonnet reasoning mode
            if "claude-3-7" in self.model.lower() or "claude-3.7" in self.model.lower():
                body["thinking"] = {
                    "type": "enabled",
                    "budget_tokens": 1024
                }
                body["max_tokens"] = 4096  # Must be greater than budget_tokens

            # Anthropic does not allow temperature != 1 when thinking is enabled
            if "thinking" not in body:
                body["temperature"] = 0.7

            with httpx.Client(timeout=self.timeout) as client:
                r = client.post(url, headers=headers, json=body)
                r.raise_for_status()
                data = r.json()

            # Extract Claude content blocks (accounting for thinking/reasoning blocks)
            text_content = ""
            for block in data.get("content", []):
                if block.get("type") == "text":
                    text_content += block.get("text", "")
            if not text_content and data.get("content"):
                first_block = data["content"][0]
                if isinstance(first_block, dict):
                    text_content = first_block.get("text") or first_block.get("thinking") or ""
            return text_content

        # Default OpenAI-compatible endpoint (OpenRouter, Google AI Studio, DeepSeek, OpenAI etc.)
        url = f"{self.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

        model_lower = self.model.lower()
        is_openai_reasoning = ("api.openai.com" in self.base_url or "openai" in self.model.lower()) and ("o1" in model_lower or "o3" in model_lower) and "openrouter" not in self.base_url
        is_deepseek_reasoning = ("deepseek" in self.base_url or "deepseek" in model_lower) and ("reasoner" in model_lower or "r1" in model_lower) and "openrouter" not in self.base_url
        is_nvidia_reasoning = (
            ("nvidia" in self.base_url or "nvidia" in model_lower) and
            (
                ("nemotron" in model_lower and "chat" not in model_lower) or
                "reasoner" in model_lower or
                "reasoning" in model_lower or
                "r1" in model_lower or
                "glm-5" in model_lower
            )
        )

        # Build messages list
        messages = []
        if system:
            role = "developer" if is_openai_reasoning else "system"
            messages.append({"role": role, "content": system})
        messages.append({"role": "user", "content": user})

        body = {
            "model": self.model,
            "messages": messages,
        }

        # Apply parameters based on provider/model configurations
        if is_openai_reasoning:
            # OpenAI o1/o3 do not support temperature, and prefer max_completion_tokens
            body["max_completion_tokens"] = 16384
        elif is_deepseek_reasoning:
            # DeepSeek reasoner does not support temperature
            body["max_tokens"] = 8192
        elif is_nvidia_reasoning:
            body["temperature"] = 1.0
            body["top_p"] = 0.95
            body["max_tokens"] = 16384
            body["reasoning_budget"] = 16384
            body["chat_template_kwargs"] = {"enable_thinking": True}
        else:
            # Default OpenAI-compatible models
            body["temperature"] = 0.7
            body["max_tokens"] = 4096

        with httpx.Client(timeout=self.timeout) as client:
            r = client.post(url, headers=headers, json=body)
            r.raise_for_status()
            data = r.json()
        return data["choices"][0]["message"]["content"]


def _default_system_prompt(multi_strand: bool) -> str:
    if not multi_strand:
        return (
            "You are a quantitative researcher writing WorldQuant BRAIN FASTEXPR alphas. "
            "Return ONLY a JSON array of expression strings. No markdown."
        )
    return (
        "You are a senior quantitative researcher writing WorldQuant BRAIN FASTEXPR alphas. "
        "Favor composite, multi-signal ideas over single-operator one-liners: combine 2-4 "
        "economically distinct sub-signals (e.g. a momentum term, a mean-reversion term, a "
        "liquidity/volume term, a cross-sectional group-relative term) rather than proposing "
        "the same shape repeatedly. "
        "Return ONLY a JSON array. Each element is EITHER a plain FASTEXPR expression string, "
        "OR an object: "
        '{"strands": [{"expr": "<FASTEXPR sub-expression>", "rationale": "<one line>"}, ...], '
        '"weights": [<float>, ...] (optional, defaults to equal), '
        '"combiner": "rank_sum" | "zscore_sum" | "raw_sum", '
        '"rationale": "<one line describing the composite thesis>"}. '
        "No markdown, no commentary outside the JSON array."
    )


def _build_user_prompt(
    template: str | None,
    *,
    n: int,
    region: str,
    fields: list[str],
    feedback: str | None,
    multi_strand: bool,
) -> str:
    if template:
        user = template
        user = user.replace("{n}", str(n))
        user = user.replace("{region}", str(region))
        user = user.replace("{fields}", ", ".join(fields[:20]))
        user = user.replace("{feedback}", feedback or "")
        return user

    user = (
        f"Propose {n} diverse REGULAR FASTEXPR alpha ideas for region={region}. "
        f"Prefer fields from: {', '.join(fields[:20])}. "
        "Use operators like ts_delta, ts_rank, ts_zscore, group_rank, rank, group_neutralize. "
    )
    if multi_strand:
        user += (
            "Aim for at least half the ideas to be multi-strand composites combining distinct "
            "signals rather than a single operator applied once. "
        )
    if feedback:
        user += f" Feedback from prior fails: {feedback[:500]}"
    return user


def _parse_candidates(content: str) -> list[LlmCandidate]:
    content = content.strip()
    if content.startswith("```"):
        content = re.sub(r"^```(?:json)?\s*", "", content)
        content = re.sub(r"\s*```$", "", content)

    try:
        data = json.loads(content)
    except json.JSONDecodeError:
        data = None

    out: list[LlmCandidate] = []
    if isinstance(data, list):
        for item in data:
            cand = _coerce_candidate(item)
            if cand:
                out.append(cand)
        if out:
            return out

    # Fallback: line-based plain expressions
    for line in content.splitlines():
        line = line.strip().strip("-").strip("`").strip()
        if line and not line.startswith("#") and "(" in line:
            out.append(LlmCandidate(expression=line))
    return out


def _coerce_candidate(item: Any) -> LlmCandidate | None:
    if isinstance(item, str):
        expr = item.strip()
        return LlmCandidate(expression=expr) if expr else None

    if isinstance(item, dict):
        strands_raw = item.get("strands")
        if isinstance(strands_raw, list) and len(strands_raw) >= 2:
            strands: list[dict[str, str]] = []
            for s in strands_raw:
                if isinstance(s, dict) and s.get("expr"):
                    strands.append({"expr": str(s["expr"]).strip(), "rationale": str(s.get("rationale", ""))})
                elif isinstance(s, str) and s.strip():
                    strands.append({"expr": s.strip(), "rationale": ""})
            if len(strands) >= 2:
                weights = item.get("weights")
                weights = [float(w) for w in weights] if isinstance(weights, list) and len(weights) == len(strands) else None
                combiner = str(item.get("combiner") or "rank_sum")
                if combiner not in ("rank_sum", "zscore_sum", "raw_sum"):
                    combiner = "rank_sum"
                return LlmCandidate(
                    strands=strands,
                    weights=weights,
                    combiner=combiner,
                    rationale=str(item.get("rationale", "")),
                )
        expr = item.get("expression") or item.get("expr") or item.get("regular")
        if expr:
            return LlmCandidate(expression=str(expr).strip(), rationale=str(item.get("rationale", "")))
    return None
