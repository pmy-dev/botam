"""표준 신고 유형과 '같은 원인일 수 있는 유형 조합' 정의.

COMPATIBILITY 는 서로 다른 유형의 신고를 하나의 잠재 문제로 연결할 때 쓰는 근거다.
값은 0~1 (1 = 같은 원인일 가능성이 높은 조합). 정의되지 않은 조합은 0.
"""

CATEGORIES: dict[str, str] = {
    "drainage": "배수·침수",
    "road": "도로·보도 파손",
    "pedestrian": "보행 안전",
    "lighting": "가로등·조명",
    "facility": "공공시설물 고장",
    "construction": "공사장 안전·불편",
    "traffic": "교통·주정차",
    "waste": "쓰레기·환경",
    "odor_noise": "악취·소음",
    "other": "기타",
}

_PAIRS: dict[tuple[str, str], float] = {
    ("drainage", "drainage"): 1.0,
    ("drainage", "pedestrian"): 0.8,   # 물 고임 → 미끄러운 보행로
    ("drainage", "road"): 0.7,          # 배수 불량 → 포장 침하·파손
    ("drainage", "odor_noise"): 0.6,    # 하수 역류 → 악취
    ("drainage", "construction"): 0.6,  # 공사 토사 → 우수받이 막힘
    ("road", "road"): 1.0,
    ("road", "pedestrian"): 0.8,
    ("road", "construction"): 0.7,
    ("road", "traffic"): 0.5,
    ("pedestrian", "pedestrian"): 1.0,
    ("pedestrian", "lighting"): 0.7,    # 어두운 길 → 보행 위험
    ("pedestrian", "construction"): 0.8,
    ("pedestrian", "traffic"): 0.6,
    ("lighting", "lighting"): 1.0,
    ("lighting", "facility"): 0.6,      # 전기 설비 고장 공통 원인
    ("facility", "facility"): 1.0,
    ("construction", "construction"): 1.0,
    ("construction", "traffic"): 0.6,
    ("construction", "odor_noise"): 0.6,
    ("construction", "waste"): 0.5,
    ("traffic", "traffic"): 1.0,
    ("waste", "waste"): 1.0,
    ("waste", "odor_noise"): 0.7,
    ("odor_noise", "odor_noise"): 1.0,
    ("other", "other"): 0.5,
}


def compatibility(a: str, b: str) -> float:
    return _PAIRS.get((a, b)) or _PAIRS.get((b, a)) or 0.0


# mock 모드(LLM 키 없음)에서 쓰는 간단한 키워드 분류
KEYWORDS: dict[str, list[str]] = {
    "drainage": ["물", "고여", "고임", "배수", "역류", "침수", "빗물", "하수", "맨홀"],
    "road": ["포트홀", "파손", "패임", "균열", "침하", "보도블록", "아스팔트"],
    "pedestrian": ["미끄", "넘어", "보행", "횡단", "위험", "걸려"],
    "lighting": ["가로등", "보안등", "어둡", "조명", "불이 꺼"],
    "facility": ["벤치", "고장", "펜스", "난간", "표지판", "놀이터"],
    "construction": ["공사", "가설", "펜스", "흙", "토사", "덤프"],
    "traffic": ["주차", "주정차", "신호", "차량", "교통"],
    "waste": ["쓰레기", "투기", "폐기물"],
    "odor_noise": ["악취", "냄새", "소음", "시끄"],
}
