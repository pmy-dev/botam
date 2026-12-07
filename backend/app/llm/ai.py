"""AI 분석 기능 (신고 구조화 · 연관 판단 · 클러스터 요약).

LLM_PROVIDER 설정으로 공급자를 고른다.
- openai   : OPENAI_CHAT_MODEL (기본 gpt-5.4-mini, 저비용)
- anthropic: CLAUDE_MODEL
결과는 호출부에서 DB·캐시에 저장하므로 같은 작업을 다시 호출하지 않는다.
"""

import json

from ..categories import CATEGORIES
from ..config import settings
from . import claude, openai_chat
from ..services.privacy import mask_pii
from .types import LlmResult, LlmUnavailable

__all__ = ["LlmResult", "LlmUnavailable", "structure_report", "judge_relation", "summarize_cluster", "draft_reply", "call_json"]


def call_json(system: str, user: str, schema: dict, effort: str = "low", max_tokens: int = 4000) -> LlmResult:
    backend = openai_chat if settings.llm_provider == "openai" else claude
    return backend.call_json(system, user, schema, effort, max_tokens)


# ---------------------------------------------------------------- 1. 신고 구조화

_STRUCTURE_SCHEMA = {
    "type": "object",
    "properties": {
        "category": {"type": "string", "enum": list(CATEGORIES)},
        "facility": {"type": "string", "description": "관련 시설물 (예: 빗물받이, 보도블록, 가로등). 없으면 빈 문자열"},
        "symptoms": {"type": "array", "items": {"type": "string"}},
        "hazards": {"type": "array", "items": {"type": "string"}},
        "severity": {"type": "string", "enum": ["low", "medium", "high"]},
        "summary": {"type": "string"},
        "uncertainty": {"type": "string", "description": "정보가 부족하거나 모호한 점. 없으면 빈 문자열"},
    },
    "required": ["category", "facility", "symptoms", "hazards", "severity", "summary", "uncertainty"],
    "additionalProperties": False,
}

_STRUCTURE_SYSTEM = (
    "당신은 지자체 시민 신고를 표준 형식으로 정리하는 분석가입니다. "
    "신고 원문에 있는 사실만 추출하고 추측으로 내용을 더하지 마세요. "
    "category 는 다음 표준 유형 코드 중 하나입니다: "
    + ", ".join(f"{k}({v})" for k, v in CATEGORIES.items())
    + ". severity 는 시민 안전에 대한 즉각적 위험 정도입니다. "
    "summary 는 담당 공무원이 읽을 한 문장 요약입니다. 모든 값은 한국어로 작성합니다."
)


def structure_report(title: str, description: str, citizen_category: str) -> LlmResult:
    user = (
        f"<시민이 선택한 유형>{CATEGORIES.get(citizen_category, citizen_category)}</시민이 선택한 유형>\n"
        f"<제목>{mask_pii(title)}</제목>\n<내용>{mask_pii(description)}</내용>"
    )
    return call_json(_STRUCTURE_SYSTEM, user, _STRUCTURE_SCHEMA, effort="low", max_tokens=2000)


_BRIEF_RULES = (
    "근거·요약 문장 형식:\n"
    "- 개조식. 한 줄에 한 항목, 줄바꿈으로 구분, 줄 앞에 기호(-, •, 숫자)를 붙이지 않음\n"
    "- 한 줄 40자 안팎. 어미는 '~임', '~함', '~했음', '~가능성', '~필요', '~확인'처럼 짧게 끝냄 ('~습니다' 금지)\n"
    "- 주어진 측정값(거리 m, 시간, 건수 등)을 그대로 넣어 근거를 수치로 보여 줌. 없는 수치는 만들지 않음"
)


# ---------------------------------------------------------------- 2. 연관 판단

_RELATION_SCHEMA = {
    "type": "object",
    "properties": {
        "related": {"type": "string", "enum": ["related", "unrelated", "uncertain"]},
        "confidence": {"type": "number", "description": "0~1"},
        "shared_cause": {"type": "string", "description": "공통 원인 후보. unrelated 면 빈 문자열"},
        "reason": {"type": "string", "description": "담당자가 검토할 판단 근거. 개조식 2~3줄 (줄바꿈 구분)"},
    },
    "required": ["related", "confidence", "shared_cause", "reason"],
    "additionalProperties": False,
}

_RELATION_SYSTEM = (
    "당신은 도시 시설 관리 전문가입니다. 두 시민 신고가 하나의 공통 원인(같은 시설 결함, 같은 공사 영향 등)에서 "
    "비롯되었을 가능성을 판단합니다. 신고 유형이 달라도 물리적으로 인과 관계가 설명되면 related 입니다. "
    "가깝고 시기가 겹쳐도 원인이 다르면(예: 고장 신고와 신규 설치 요청, 하수 악취와 식당 음식 냄새) unrelated 입니다. "
    "근거가 부족하면 uncertain 으로 답하세요. 이 판단은 확정이 아니라 담당자 검토용 후보입니다. 한국어로 답합니다.\n"
    + _BRIEF_RULES
)


def judge_relation(a: dict, b: dict, metrics: dict) -> LlmResult:
    """a, b: {title, description, category, occurred_at, address}, metrics: {distance_m, hours_apart, semantic_sim}"""
    a = {k: mask_pii(v) if isinstance(v, str) else v for k, v in a.items()}
    b = {k: mask_pii(v) if isinstance(v, str) else v for k, v in b.items()}
    user = (
        f"<신고A>{json.dumps(a, ensure_ascii=False)}</신고A>\n"
        f"<신고B>{json.dumps(b, ensure_ascii=False)}</신고B>\n"
        f"<측정값>거리 {metrics['distance_m']:.0f}m, 발생 시각 차이 {metrics['hours_apart']:.1f}시간, "
        f"의미 유사도 {metrics['semantic_sim']:.2f}</측정값>"
    )
    return call_json(_RELATION_SYSTEM, user, _RELATION_SCHEMA, effort="low", max_tokens=3000)


# ---------------------------------------------------------------- 3. 클러스터 요약·권고

_CLUSTER_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string", "description": "잠재 문제 후보 제목 (30자 이내, '~ 의심' 형태)"},
        "summary": {"type": "string", "description": "무슨 일인지. 개조식 2~3줄 (줄바꿈 구분)"},
        "cause_hypothesis": {"type": "string", "description": "공통 원인 후보. 개조식 2~4줄 (줄바꿈 구분)"},
        "recommendation": {"type": "string", "description": "현장 확인 권고 조치. 개조식 2~4줄 (줄바꿈 구분)"},
        "uncertainty": {"type": "string"},
    },
    "required": ["title", "summary", "cause_hypothesis", "recommendation", "uncertainty"],
    "additionalProperties": False,
}

_CLUSTER_SYSTEM = (
    "당신은 지자체 도시 시설 담당자를 돕는 분석가입니다. 서로 연결된 시민 신고 묶음과 주변 맥락 데이터를 보고 "
    "잠재 도시문제 후보를 정리합니다. 확정된 사고·고장처럼 단정하지 말고 '의심', '가능성'으로 표현하세요. "
    "권고는 담당자가 바로 실행할 수 있는 현장 확인 조치로 씁니다. 한국어로 답합니다.\n"
    "작성 형식 (summary·cause_hypothesis·recommendation 공통):\n"
    "- 개조식. 한 줄에 한 항목, 줄바꿈으로 구분, 줄 앞에 기호(-, •, 숫자)를 붙이지 않음\n"
    "- 한 줄 40자 안팎. 어미는 '~임', '~함', '~했음', '~가능성', '~필요', '~확인'처럼 짧게 끝냄 ('~습니다' 금지)\n"
    "- 주어진 수치(신고 건수, 기간·시간, 거리 m, 시설물 거리, 공감 수)를 그대로 넣어 근거를 수치로 보여 줌. 없는 수치는 만들지 않음\n"
    "- 예시:\n신고 6건이 47시간 안에 집중\n빗물받이 14m·맨홀 48m 인접\n유입구 막힘으로 배수 저하 가능성\n저지대 구조적 침수 가능성"
)


def summarize_cluster(reports: list[dict], context: dict) -> LlmResult:
    reports = [{k: mask_pii(v) if isinstance(v, str) else v for k, v in r.items()} for r in reports]
    user = (
        f"<연결된 신고>{json.dumps(reports, ensure_ascii=False)}</연결된 신고>\n"
        f"<주변 맥락>{json.dumps(context, ensure_ascii=False)}</주변 맥락>"
    )
    return call_json(_CLUSTER_SYSTEM, user, _CLUSTER_SCHEMA, effort="low", max_tokens=4000)


# ---------------------------------------------------------------- 4. 시민 회신 초안

_REPLY_SCHEMA = {
    "type": "object",
    "properties": {"reply": {"type": "string", "description": "시민에게 보낼 회신 (2~4문장)"}},
    "required": ["reply"],
    "additionalProperties": False,
}

_REPLY_SYSTEM = (
    "당신은 지자체 담당 부서가 시민 신고에 보내는 처리 결과 회신을 쓰는 공무원입니다. "
    "제공된 '완료한 점검 항목'과 '현장 메모'에 있는 사실만 쓰고, 하지 않은 조치나 일정을 약속하지 마세요. "
    "시민이 이해하기 쉬운 말로 2~4문장, 정중한 존댓말로 씁니다. 담당자 이름·연락처·내부 사정·예산·다른 시민 정보는 쓰지 않습니다. "
    "마지막 문장은 같은 문제가 다시 생기면 신고해 달라는 안내로 끝냅니다."
)


def draft_reply(info: dict) -> LlmResult:
    info = {k: (mask_pii(v) if isinstance(v, str) else v) for k, v in info.items()}
    return call_json(_REPLY_SYSTEM, json.dumps(info, ensure_ascii=False), _REPLY_SCHEMA, "low", 800)


# ---------------------------------------------------------------- 5. 기존 판단 근거 개조식 변환 (판단 결과는 그대로)

_REWRITE_SCHEMA = {
    "type": "object",
    "properties": {"items": {"type": "array", "items": {
        "type": "object", "properties": {"id": {"type": "string"}, "reason": {"type": "string"}},
        "required": ["id", "reason"], "additionalProperties": False}}},
    "required": ["items"],
    "additionalProperties": False,
}


def rewrite_reasons(items: list[dict]) -> LlmResult:
    """items: [{id, reason, 측정값}] → 같은 내용을 개조식으로. 판단(연관 여부)은 바꾸지 않는다."""
    system = ("두 시민 신고의 연관성 판단 근거 문장을 담당자가 빨리 읽도록 개조식으로 다시 씁니다. "
              "원문의 판단과 내용을 바꾸거나 새 사실을 더하지 마세요. 원문에 있는 수치와 측정값만 씁니다. 2~3줄.\n" + _BRIEF_RULES)
    return call_json(system, json.dumps(items, ensure_ascii=False), _REWRITE_SCHEMA, effort="low", max_tokens=6000)
