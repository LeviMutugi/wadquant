import unittest
from unittest.mock import MagicMock, patch

import httpx
import pytest

from wadquant_worker.pipeline.llm import LLMClient, LLMConfigError


@patch("httpx.Client")
def test_openai_reasoning_model(mock_client_cls):
    # Setup mock response
    mock_client = MagicMock()
    mock_client_cls.return_value.__enter__.return_value = mock_client
    
    mock_response = MagicMock()
    mock_response.json.return_value = {
        "choices": [
            {
                "message": {
                    "role": "assistant",
                    "content": '["ts_delta(close, 5)"]'
                }
            }
        ]
    }
    mock_client.post.return_value = mock_response

    # Instantiate client with OpenAI reasoning model (e.g., o1-mini)
    client = LLMClient(
        api_key="sk-openai-key",
        base_url="https://api.openai.com/v1",
        model="o1-mini"
    )

    alphas = client.propose_alphas(n=1)
    
    # Assert correct parameters sent to API
    mock_client.post.assert_called_once()
    args, kwargs = mock_client.post.call_args
    body = kwargs["json"]
    headers = kwargs["headers"]
    
    # OpenAI reasoning models should:
    # 1. Use "developer" role for system prompt
    # 2. Omit "temperature"
    # 3. Use "max_completion_tokens"
    assert body["model"] == "o1-mini"
    assert body["messages"][0]["role"] == "developer"
    assert "temperature" not in body
    assert "max_tokens" not in body
    assert body["max_completion_tokens"] == 16384
    assert headers["Authorization"] == "Bearer sk-openai-key"
    assert alphas == ["ts_delta(close, 5)"]


@patch("httpx.Client")
def test_deepseek_reasoning_model(mock_client_cls):
    mock_client = MagicMock()
    mock_client_cls.return_value.__enter__.return_value = mock_client
    
    mock_response = MagicMock()
    mock_response.json.return_value = {
        "choices": [
            {
                "message": {
                    "role": "assistant",
                    "content": '["ts_rank(close, 10)"]'
                }
            }
        ]
    }
    mock_client.post.return_value = mock_response

    # Instantiate client with DeepSeek reasoning model
    client = LLMClient(
        api_key="sk-deepseek-key",
        base_url="https://api.deepseek.com/v1",
        model="deepseek-reasoner"
    )

    alphas = client.propose_alphas(n=1)
    
    mock_client.post.assert_called_once()
    args, kwargs = mock_client.post.call_args
    body = kwargs["json"]
    
    # DeepSeek reasoning models should:
    # 1. Use "system" role (not "developer")
    # 2. Omit "temperature"
    assert body["model"] == "deepseek-reasoner"
    assert body["messages"][0]["role"] == "system"
    assert "temperature" not in body
    assert body["max_tokens"] == 8192
    assert alphas == ["ts_rank(close, 10)"]


@patch("httpx.Client")
def test_nvidia_reasoning_model(mock_client_cls):
    mock_client = MagicMock()
    mock_client_cls.return_value.__enter__.return_value = mock_client
    
    mock_response = MagicMock()
    mock_response.json.return_value = {
        "choices": [
            {
                "message": {
                    "role": "assistant",
                    "content": '["ts_zscore(close, 20)"]'
                }
            }
        ]
    }
    mock_client.post.return_value = mock_response

    # Instantiate client with NVIDIA NIM nemotron reasoning model
    client = LLMClient(
        api_key="nvapi-key",
        base_url="https://integrate.api.nvidia.com/v1",
        model="nvidia/nemotron-3-ultra-550b-a55b"
    )

    alphas = client.propose_alphas(n=1)
    
    mock_client.post.assert_called_once()
    args, kwargs = mock_client.post.call_args
    body = kwargs["json"]
    
    # NVIDIA reasoning models should:
    # 1. Include chat_template_kwargs with enable_thinking: True
    # 2. Include reasoning_budget: 16384
    # 3. Include max_tokens: 16384
    # 4. Include temperature: 1.0, top_p: 0.95
    assert body["model"] == "nvidia/nemotron-3-ultra-550b-a55b"
    assert body["chat_template_kwargs"] == {"enable_thinking": True}
    assert body["reasoning_budget"] == 16384
    assert body["max_tokens"] == 16384
    assert body["temperature"] == 1.0
    assert body["top_p"] == 0.95
    assert alphas == ["ts_zscore(close, 20)"]


@patch("httpx.Client")
def test_anthropic_thinking_model(mock_client_cls):
    mock_client = MagicMock()
    mock_client_cls.return_value.__enter__.return_value = mock_client
    
    mock_response = MagicMock()
    mock_response.json.return_value = {
        "content": [
            {
                "type": "thinking",
                "thinking": "Here is the chain of thought..."
            },
            {
                "type": "text",
                "text": '["group_rank(close, industry)"]'
            }
        ]
    }
    mock_client.post.return_value = mock_response

    # Instantiate client with Anthropic Claude 3.7 Sonnet
    client = LLMClient(
        api_key="sk-ant-key",
        base_url="https://api.anthropic.com",
        model="claude-3-7-sonnet-20250219"
    )

    alphas = client.propose_alphas(n=1)
    
    mock_client.post.assert_called_once()
    args, kwargs = mock_client.post.call_args
    body = kwargs["json"]
    headers = kwargs["headers"]
    
    # Anthropic thinking models should:
    # 1. Include thinking parameters (type: enabled, budget_tokens: 1024)
    # 2. Set max_tokens to 4096
    # 3. Omit temperature (or set it to 1/none when thinking is enabled)
    assert body["model"] == "claude-3-7-sonnet-20250219"
    assert body["thinking"] == {"type": "enabled", "budget_tokens": 1024}
    assert body["max_tokens"] == 4096
    assert "temperature" not in body
    assert headers["x-api-key"] == "sk-ant-key"
    assert alphas == ["group_rank(close, industry)"]


@patch("httpx.Client")
def test_nvidia_glm5_reasoning_model(mock_client_cls):
    mock_client = MagicMock()
    mock_client_cls.return_value.__enter__.return_value = mock_client
    
    mock_response = MagicMock()
    mock_response.json.return_value = {
        "choices": [
            {
                "message": {
                    "role": "assistant",
                    "content": '["ts_delta(volume, 3)"]'
                }
            }
        ]
    }
    mock_client.post.return_value = mock_response

    # GLM 5.2 on NVIDIA NIM
    client = LLMClient(
        api_key="nvapi-key",
        base_url="https://integrate.api.nvidia.com/v1",
        model="thudm/glm-5.2"
    )

    alphas = client.propose_alphas(n=1)
    
    mock_client.post.assert_called_once()
    args, kwargs = mock_client.post.call_args
    body = kwargs["json"]
    
    # Should enable reasoning parameters
    assert body["model"] == "thudm/glm-5.2"
    assert body["chat_template_kwargs"] == {"enable_thinking": True}
    assert body["reasoning_budget"] == 16384
    assert body["temperature"] == 1.0
    assert alphas == ["ts_delta(volume, 3)"]


@patch("httpx.Client")
def test_nvidia_standard_chat_model(mock_client_cls):
    mock_client = MagicMock()
    mock_client_cls.return_value.__enter__.return_value = mock_client
    
    mock_response = MagicMock()
    mock_response.json.return_value = {
        "choices": [
            {
                "message": {
                    "role": "assistant",
                    "content": '["ts_delta(volume, 3)"]'
                }
            }
        ]
    }
    mock_client.post.return_value = mock_response

    # Standard Nemotron Chat model on NVIDIA NIM (should NOT trigger reasoning parameters)
    client = LLMClient(
        api_key="nvapi-key",
        base_url="https://integrate.api.nvidia.com/v1",
        model="nvidia/nemotron-3-70b-chat"
    )

    alphas = client.propose_alphas(n=1)
    
    mock_client.post.assert_called_once()
    args, kwargs = mock_client.post.call_args
    body = kwargs["json"]
    
    # Should use default (not reasoning) parameters
    assert body["model"] == "nvidia/nemotron-3-70b-chat"
    assert "chat_template_kwargs" not in body
    assert "reasoning_budget" not in body
    assert body["temperature"] == 0.7
    assert body["max_tokens"] == 4096
    assert alphas == ["ts_delta(volume, 3)"]


@patch("httpx.Client")
def test_propose_batch_retries_transient_error_then_succeeds(mock_client_cls):
    mock_client = MagicMock()
    mock_client_cls.return_value.__enter__.return_value = mock_client
    ok_resp = MagicMock()
    ok_resp.json.return_value = {"choices": [{"message": {"content": '["rank(close)"]'}}]}
    mock_client.post.side_effect = [httpx.ConnectError("boom"), ok_resp]

    client = LLMClient(api_key="k", max_retries=3, retry_base_delay=0.001)
    result = client.propose_batch(n=1)

    assert result.ok
    assert result.attempts == 2
    assert result.expressions == ["rank(close)"]
    assert mock_client.post.call_count == 2


@patch("httpx.Client")
def test_propose_batch_exhausts_retries_and_reports_failure(mock_client_cls):
    mock_client = MagicMock()
    mock_client_cls.return_value.__enter__.return_value = mock_client
    mock_client.post.side_effect = httpx.ConnectError("still down")

    client = LLMClient(api_key="k", max_retries=3, retry_base_delay=0.001)
    result = client.propose_batch(n=1)

    assert not result.ok
    assert result.attempts == 3
    assert result.error_type == "transient"
    assert mock_client.post.call_count == 3


@patch("httpx.Client")
def test_propose_batch_auth_error_fails_fast_without_retry(mock_client_cls):
    mock_client = MagicMock()
    mock_client_cls.return_value.__enter__.return_value = mock_client
    resp = MagicMock()
    resp.raise_for_status.side_effect = httpx.HTTPStatusError(
        "401", request=MagicMock(), response=MagicMock(status_code=401)
    )
    mock_client.post.return_value = resp

    client = LLMClient(api_key="bad-key", max_retries=3, retry_base_delay=0.001)
    with pytest.raises(LLMConfigError):
        client.propose_batch(n=1)

    # No retries burned on a config/auth problem — it fails on the first attempt.
    assert mock_client.post.call_count == 1


@patch("httpx.Client")
def test_propose_batch_parses_multi_strand_structured_candidates(mock_client_cls):
    mock_client = MagicMock()
    mock_client_cls.return_value.__enter__.return_value = mock_client
    content = (
        '[{"strands": [{"expr": "ts_delta(close,5)", "rationale": "mom"}, '
        '{"expr": "ts_zscore(volume,20)", "rationale": "vol"}], '
        '"combiner": "rank_sum", "rationale": "combo"}, "rank(close)"]'
    )
    resp = MagicMock()
    resp.json.return_value = {"choices": [{"message": {"content": content}}]}
    mock_client.post.return_value = resp

    client = LLMClient(api_key="k")
    result = client.propose_batch(n=2)

    assert result.ok
    assert len(result.candidates) == 2
    assert len(result.candidates[0].strands) == 2
    assert result.candidates[1].expression == "rank(close)"
    meta = result.to_meta()
    assert meta["multiStrandCount"] == 1

