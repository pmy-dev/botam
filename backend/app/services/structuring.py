"""신고 1건 분석: 구조화(LLM, 실패 시 규칙 기반) + 임베딩(OpenAI, 없으면 mock) → report_analyses 저장."""

from sqlalchemy import update
from sqlalchemy.orm import Session

from ..categories import KEYWORDS
from ..config import settings
from ..llm import ai
from ..llm.embeddings import embed_model_name, embed_texts
from ..models import AiLog, CitizenReport, ReportAnalysis


def _rule_based(report: CitizenReport) -> dict:
    text = f"{report.title} {report.description}"
    scores = {cat: sum(kw in text for kw in kws) for cat, kws in KEYWORDS.items()}
    best = max(scores, key=scores.get)
    category = best if scores[best] > 0 else report.category
    return {
        "category": category,
        "facility": "",
        "symptoms": [],
        "hazards": [],
        "severity": "medium" if any(k in text for k in ("위험", "미끄", "넘어", "다쳤")) else "low",
        "summary": report.title,
        "uncertainty": "규칙 기반 분류 결과(AI 미사용)",
    }


def report_text(report: CitizenReport) -> str:
    return f"{report.title}\n{report.description}"


def analyze_report(db: Session, report: CitizenReport) -> ReportAnalysis:
    try:
        result = ai.structure_report(report.title, report.description, report.category)
        extracted, llm_model = result.data, result.model
        db.add(AiLog(provider=settings.llm_provider, model=result.model, purpose="structure",
                     report_id=report.id, request_id=result.request_id))
    except ai.LlmUnavailable as e:
        extracted, llm_model = _rule_based(report), "rule-based"
        db.add(AiLog(provider="mock", model="rule-based", purpose="structure",
                     report_id=report.id, ok=settings_missing(e), detail=str(e)))

    [embedding] = embed_texts([report_text(report)])

    analysis = report.analysis or ReportAnalysis(report_id=report.id)
    analysis.category = extracted["category"]
    analysis.extracted = extracted
    analysis.severity = extracted["severity"]
    analysis.embedding = embedding
    analysis.llm_model = llm_model
    analysis.embed_model = embed_model_name()
    db.add(analysis)
    # 분석 중 시민이 취소한 경우 등은 덮어쓰지 않도록, 메모리의 옛 상태가 아니라 DB의 현재 상태를 조건으로 갱신
    db.execute(update(CitizenReport).where(CitizenReport.id == report.id,
                                           CitizenReport.status.in_(["received", "analyzing"])).values(status="reviewing"))
    db.commit()
    return analysis


def settings_missing(e: Exception) -> bool:
    """키 미설정으로 mock 을 쓴 경우는 정상(ok=True), 실제 API 오류는 ok=False 로 기록."""
    return "미설정" in str(e)
