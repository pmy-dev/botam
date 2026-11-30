from fastapi import APIRouter

from ..services import busan_stats

router = APIRouter(prefix="/api/busan", tags=["busan"])


@router.get("/stats")
def busan_complaint_stats():
    s = busan_stats.summary()
    return s or {"error": "부산 민원 통계를 가져오지 못했습니다. (공공데이터포털 인증키·활용신청 확인)"}
