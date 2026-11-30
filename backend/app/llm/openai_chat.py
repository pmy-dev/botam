"""OpenAI 대화 모델 호출부 (JSON 스키마 고정 응답). 비용 절감용 분석 모델로 사용."""

import json

import openai

from ..config import settings
from .types import LlmResult, LlmUnavailable

_client: openai.OpenAI | None = None


def call_json(system: str, user: str, schema: dict, effort: str, max_tokens: int) -> LlmResult:
    global _client
    if not settings.openai_api_key:
        raise LlmUnavailable("OPENAI_API_KEY 미설정")
    if _client is None:
        _client = openai.OpenAI(api_key=settings.openai_api_key, timeout=60.0)
    try:
        resp = _client.chat.completions.create(
            model=settings.openai_chat_model,
            messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
            response_format={"type": "json_schema", "json_schema": {"name": "result", "schema": schema, "strict": True}},
            reasoning_effort=effort if effort in ("low", "medium", "high") else "low",
            max_completion_tokens=max_tokens,
        )
    except openai.APIStatusError as e:
        raise LlmUnavailable(f"OpenAI API 오류 {e.status_code}: {e.message}") from e
    except openai.APIConnectionError as e:
        raise LlmUnavailable("OpenAI API 연결 실패") from e

    choice = resp.choices[0]
    if choice.finish_reason == "length":
        raise LlmUnavailable("응답이 max_tokens 에서 잘림")
    if getattr(choice.message, "refusal", None):
        raise LlmUnavailable("모델이 요청을 거절함")
    return LlmResult(data=json.loads(choice.message.content), model=resp.model, request_id=resp.id)
