"""OpenAI-compatible LLM client via OpenRouter (BYOK from job payload)."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx

logger = logging.getLogger(__name__)


class LLMClient:
    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = "https://openrouter.ai/api/v1",
        model: str = "deepseek/deepseek-chat",
        timeout: float = 60.0,
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout

    @classmethod
    def from_payload_or_env(
        cls,
        payload: dict[str, Any] | None,
        *,
        env_key: str = "",
        env_base: str = "https://openrouter.ai/api/v1",
        env_model: str = "deepseek/deepseek-chat",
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
        return cls(str(key), base_url=str(base), model=str(model))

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
        fields = fields or ["close", "volume", "vwap", "returns"]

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
            content = self._chat(system, user)
        except Exception as e:
            logger.warning("LLM chat failed: %s", e)
            return []

        return _parse_expr_list(content)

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


def _parse_expr_list(content: str) -> list[str]:
    content = content.strip()
    # Strip markdown fences
    if content.startswith("```"):
        content = re.sub(r"^```(?:json)?\s*", "", content)
        content = re.sub(r"\s*```$", "", content)
    try:
        data = json.loads(content)
        if isinstance(data, list):
            return [str(x).strip() for x in data if str(x).strip()]
    except json.JSONDecodeError:
        pass
    # Fallback: line-based
    exprs = []
    for line in content.splitlines():
        line = line.strip().strip("-").strip("`").strip()
        if line and not line.startswith("#") and "(" in line:
            exprs.append(line)
    return exprs
