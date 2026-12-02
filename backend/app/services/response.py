"""대응 권고: 이상징후 유형·주변 시설물에 따른 현장 점검 항목(규칙 기반, AI 비용 없음) + 담당자 목록."""

CHECK_TEMPLATES: dict[str, list[str]] = {
    "drainage": ["빗물받이 덮개·유입구 막힘(낙엽·토사) 확인", "배수관 연결부 역류 여부 확인",
                 "노면 배수 경사와 물 고임 범위 측정", "미끄럼 위험 구간 임시 통제 필요성 판단"],
    "road": ["보도블록 들뜸·침하 범위 측정", "하부 지반 공동 의심 시 탐사 요청", "임시 안전 표지 설치"],
    "pedestrian": ["보행 동선 장애물·단차 확인", "어린이·고령자 통행 시간대 위험 확인", "임시 우회 동선 안내 필요성 판단"],
    "lighting": ["소등 가로등 위치·개수 확인", "분전함·배전 회로 차단기 상태 확인", "야간 보행 위험 구간 임시 조명 필요성"],
    "facility": ["시설물 파손 부위·사용 위험 확인", "관리 주체(구청 / 사업시행자) 확인", "사용 중지 표지 필요성 판단"],
    "construction": ["공사장 출입구 세륜·토사 유출 확인", "인도 점유·자재 적치 확인", "작업 시간·소음 기준 준수 확인",
                     "시공사 시정 요청"],
    "traffic": ["신호 제어기·점멸 상태 확인", "불법 주정차 단속 요청 필요성", "통학 시간대 교통 안전 인력 배치 검토"],
    "waste": ["투기 장소·규모 확인", "수거 요청", "재발 방지 안내판·CCTV 필요성 검토"],
    "odor_noise": ["악취·소음 발생원 확인", "악취: 하수 맨홀·관로 연결부 점검", "소음: 작업 시간 위반 여부 확인"],
    "other": ["현장 상황 확인"],
}
FACILITY_CHECK = {"storm_drain": "{name} ({d}m) 막힘·파손 확인", "manhole": "{name} ({d}m) 뚜껑·역류 확인",
                  "streetlight": "{name} ({d}m) 점등 상태 확인", "cctv": "{name} ({d}m) 영상으로 현장 상황 확인"}

# 시연용 담당자 (가상)
STAFF = [
    {"name": "도로하수팀 김주무관", "department": "도로·하수 담당 부서"},
    {"name": "도로하수팀 이주무관", "department": "도로·하수 담당 부서"},
    {"name": "도로팀 박주무관", "department": "도로 담당 부서"},
    {"name": "가로등팀 최주무관", "department": "가로등 담당 부서"},
    {"name": "교통팀 정주무관", "department": "교통 담당 부서"},
    {"name": "건축팀 한주무관", "department": "공사장 관리 담당 부서"},
    {"name": "환경팀 윤주무관", "department": "환경 담당 부서"},
    {"name": "청소팀 강주무관", "department": "청소·자원순환 담당 부서"},
    {"name": "시설팀 오주무관", "department": "시설 관리주체 확인 필요 (구청 / 사업시행자)"},
    {"name": "통합운영센터 서주무관", "department": "스마트도시 통합운영센터"},
]


def check_items(categories: list[str], facilities: list[dict]) -> list[str]:
    items: list[str] = []
    for cat in categories:
        for it in CHECK_TEMPLATES.get(cat, []):
            if it not in items:
                items.append(it)
    relevant = {"drainage": ("storm_drain", "manhole"), "odor_noise": ("manhole",), "lighting": ("streetlight",),
                "pedestrian": ("cctv",), "traffic": ("cctv",)}
    kinds = {k for c in categories for k in relevant.get(c, ())}
    for f in facilities:
        if f["kind"] in kinds and len(items) < 9:
            items.append(FACILITY_CHECK[f["kind"]].format(name=f["name"], d=f["distance_m"]))
    return items[:9]
