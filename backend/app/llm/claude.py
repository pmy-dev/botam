"""Claude API 호출부 (JSON 스키마 고정 응답)."""

import json

import anthropic

from ..config import settings
from .types import LlmResult, LlmUnavailable

_client: anthropic.Anthropic | None = None

# 서버 측 거절 대비 fallbacks 를 지원하는 모델 (Haiku 는 미지원)
_FALLBACK_MODELS = ("claude-opus", "claude-sonnet", "claude-fable")


def call_json(system: str, user: str, schema: dict, effort: str, max_tokens: int) -> LlmResult:
    global _client
    if not settings.anthropic_api_key:
        raise LlmUnavailable("ANTHROPIC_API_KEY 미설정")
    if _client is None:
        _client = anthropic.Anthropic(api_key=settings.anthropic_api_key, timeout=60.0)

    kwargs = dict(
        model=settings.claude_model,
        max_tokens=max_tokens,
        system=system,
        messages=[{"role": "user", "content": user}],
        output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
    )
    try:
        if settings.claude_model.startswith(_FALLBACK_MODELS):
            response = _client.beta.messages.create(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kwargs)
        else:
            response = _client.messages.create(**kwargs)
    except anthropic.APIStatusError as e:
        raise LlmUnavailable(f"Claude API 오류 {e.status_code}: {e.message}") from e
    except anthropic.APIConnectionError as e:
        raise LlmUnavailable("Claude API 연결 실패") from e

    if response.stop_reason == "refusal":
        raise LlmUnavailable("모델이 요청을 거절함")
    if response.stop_reason == "max_tokens":
        raise LlmUnavailable("응답이 max_tokens 에서 잘림")
    text = next((b.text for b in response.content if b.type == "text"), None)
    if text is None:
        raise LlmUnavailable("텍스트 응답 없음")
    return LlmResult(data=json.loads(text), model=response.model, request_id=response._request_id)
