"""간단한 요청 빈도 제한 (장난·도배 신고 방지). 단일 서버 메모리 기반 — 운영 시 Redis 등으로 교체."""

import hashlib
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

_hits: dict[str, deque] = defaultdict(deque)
_once: set[str] = set()


def client_key(request: Request) -> str:
    ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (request.client.host if request.client else "-")
    return hashlib.sha256(ip.encode()).hexdigest()[:16]  # IP 원문은 보관하지 않음


def limit(request: Request, bucket: str, max_calls: int, per_seconds: int, message: str) -> None:
    key = f"{bucket}:{client_key(request)}"
    now = time.time()
    q = _hits[key]
    while q and q[0] < now - per_seconds:
        q.popleft()
    if len(q) >= max_calls:
        raise HTTPException(429, message)
    q.append(now)


def once(request: Request, bucket: str, target: str | int) -> bool:
    """같은 사용자가 같은 대상에 한 번만 (예: '나도 겪었어요' 중복 방지). 처음이면 True."""
    key = f"{bucket}:{client_key(request)}:{target}"
    if key in _once:
        return False
    _once.add(key)
    return True
