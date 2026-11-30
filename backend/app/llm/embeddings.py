"""OpenAI API: 신고 텍스트 임베딩 (Claude API에는 임베딩 기능이 없어 OpenAI를 사용).

키가 없으면 문자 2-gram 해시 기반 mock 임베딩을 만든다. mock 은 표현이 겹치는 신고끼리만
유사하게 나오므로 개발·화면 확인용이며, 성능 측정은 실제 임베딩으로 한다.
"""

import hashlib
import math

from openai import OpenAI

from ..config import settings

_client: OpenAI | None = None


def embed_model_name() -> str:
    return settings.openai_embed_model if settings.openai_enabled else "mock-bigram-hash"


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not settings.openai_enabled:
        return [_mock_embed(t) for t in texts]
    global _client
    if _client is None:
        _client = OpenAI(api_key=settings.openai_api_key, timeout=30.0)
    resp = _client.embeddings.create(model=settings.openai_embed_model, input=texts)
    return [d.embedding for d in sorted(resp.data, key=lambda d: d.index)]


def _mock_embed(text: str) -> list[float]:
    vec = [0.0] * settings.embed_dim
    s = "".join(text.split())
    for i in range(len(s) - 1):
        h = int(hashlib.md5(s[i : i + 2].encode()).hexdigest(), 16)
        vec[h % settings.embed_dim] += 1.0
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]
