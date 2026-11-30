from dataclasses import dataclass


class LlmUnavailable(Exception):
    """키 미설정·크레딧 부족·API 오류 등. 호출부는 규칙 기반으로 대체한다."""


@dataclass
class LlmResult:
    data: dict
    model: str
    request_id: str | None
