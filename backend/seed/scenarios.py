"""에코델타시티 가상 신고 시나리오 정의 (정답 라벨).

- LINKED: 하나의 원인에서 나온 신고 묶음. 같은 scenario_id 끼리는 '연관 있음'이 정답.
- DECOYS: 표현은 비슷하지만 원인이 다른 신고(다른 장소·다른 시기). 각자 단독이 정답.
- NOISE: 서로 무관한 단독 신고. 생성 시 서로 가깝지 않게 배치한다.

※ 모든 신고는 가상 데이터이며 실제 에코델타시티에서 발생한 사실을 의미하지 않는다.
"""

# 에코델타시티 대략 범위 (VWorld 검색으로 확인한 공원·단지 좌표 기준)
BBOX = {"lng_min": 128.903, "lng_max": 128.924, "lat_min": 35.122, "lat_max": 35.157}

# 기간: 2026-10-01 ~ 2026-11-29 (60일)
PERIOD_START = "2026-10-01T00:00:00+09:00"
PERIOD_DAYS = 59

LINKED = [
    {
        "id": "S01", "cause": "단지 앞 빗물받이(우수받이)가 낙엽·토사로 막혀 비 온 뒤 배수가 안 됨",
        "radius_m": 120, "duration_days": 3, "after_rain": True,
        "items": [("drainage", "보도에 물이 빠지지 않고 고여 있음"), ("drainage", "빗물받이에서 물이 넘침/역류"),
                  ("pedestrian", "젖은 보행로가 미끄러워 넘어질 뻔함"), ("odor_noise", "고인 물에서 냄새"),
                  ("drainage", "횡단보도 앞 웅덩이로 건너기 어려움")],
    },
    {
        "id": "S02", "cause": "인근 건설 현장에서 토사가 유출되어 도로·빗물받이를 오염",
        "radius_m": 200, "duration_days": 5, "after_rain": True,
        "items": [("construction", "공사장 출입구 주변 도로에 흙이 쌓임"), ("road", "도로가 흙탕물로 미끄럽고 지저분함"),
                  ("drainage", "빗물받이가 흙으로 막힘"), ("pedestrian", "보도가 진흙투성이라 걷기 힘듦"),
                  ("traffic", "덤프트럭 바퀴 흙이 도로에 떨어짐"), ("construction", "세륜 시설이 제대로 작동 안 하는 것 같음")],
    },
    {
        "id": "S03", "cause": "한 구간 가로등 배전 회로 고장으로 여러 가로등이 동시에 꺼짐",
        "radius_m": 180, "duration_days": 4, "after_rain": False,
        "items": [("lighting", "가로등 여러 개가 한꺼번에 꺼짐"), ("lighting", "산책로 조명이 안 들어옴"),
                  ("lighting", "밤에 길이 너무 어두움"), ("pedestrian", "어두워서 턱에 걸려 넘어짐"),
                  ("lighting", "공원 입구 보안등이 며칠째 꺼짐")],
    },
    {
        "id": "S04", "cause": "보도 하부 지반 침하로 보도블록이 내려앉고 물이 고임",
        "radius_m": 80, "duration_days": 10, "after_rain": False,
        "items": [("road", "보도블록이 움푹 꺼짐"), ("pedestrian", "보도가 기울어 유모차 밀기 위험"),
                  ("drainage", "꺼진 곳에 물이 고임"), ("road", "보도블록이 들뜨고 틈이 벌어짐")],
    },
    {
        "id": "S05", "cause": "공사 차량들이 인도와 갓길을 점유해 보행로가 막힘",
        "radius_m": 150, "duration_days": 6, "after_rain": False,
        "items": [("traffic", "공사 차량 불법 주차"), ("pedestrian", "인도가 막혀 차도로 걸어야 함"),
                  ("construction", "자재가 인도에 적치됨"), ("traffic", "등원 시간 차량 혼잡과 시야 가림"),
                  ("pedestrian", "아이들 통학로가 위험함")],
    },
    {
        "id": "S06", "cause": "하수관 연결부 문제로 하수 악취가 지속적으로 올라옴",
        "radius_m": 150, "duration_days": 12, "after_rain": False,
        "items": [("odor_noise", "맨홀 근처에서 하수 냄새"), ("odor_noise", "상가 앞에서 악취가 계속 남"),
                  ("drainage", "하수구에서 거품 섞인 물이 보임"), ("odor_noise", "창문을 열면 하수 냄새가 들어옴")],
    },
    {
        "id": "S07", "cause": "어린이 놀이터 시설물 노후·파손",
        "radius_m": 50, "duration_days": 8, "after_rain": False,
        "items": [("facility", "그네 체인이 녹슬고 흔들림"), ("facility", "미끄럼틀 이음새가 벌어짐"),
                  ("pedestrian", "아이가 놀이기구에서 다칠 뻔함"), ("facility", "놀이터 바닥 고무매트가 찢어짐")],
    },
    {
        "id": "S08", "cause": "교차로 신호 제어기 오작동",
        "radius_m": 60, "duration_days": 2, "after_rain": False,
        "items": [("traffic", "신호등이 계속 점멸만 함"), ("traffic", "교차로에서 차들이 엉켜 사고 날 뻔함"),
                  ("facility", "보행자 신호 버튼이 반응 없음"), ("traffic", "신호가 너무 짧게 바뀜")],
    },
    {
        "id": "S09", "cause": "입주 이삿짐·대형 폐기물이 공터에 반복 무단 투기",
        "radius_m": 100, "duration_days": 14, "after_rain": False,
        "items": [("waste", "공터에 이삿짐 박스가 쌓임"), ("waste", "가구가 버려져 있음"),
                  ("odor_noise", "음식물 쓰레기 냄새"), ("waste", "쓰레기 더미가 계속 커짐")],
    },
    {
        "id": "S10", "cause": "수변 산책로 저지대가 강우 후 침수되고 배수가 느림",
        "radius_m": 250, "duration_days": 2, "after_rain": True,
        "items": [("drainage", "산책로가 물에 잠김"), ("pedestrian", "산책로 진흙과 물 때문에 통행 어려움"),
                  ("facility", "산책로 벤치가 물에 잠김"), ("drainage", "물이 하루가 지나도 안 빠짐"),
                  ("pedestrian", "자전거 도로가 침수되어 미끄러움")],
    },
    {
        "id": "S11", "cause": "야간·새벽 시간대 공사 작업 소음",
        "radius_m": 200, "duration_days": 7, "after_rain": False,
        "items": [("odor_noise", "새벽부터 쿵쿵 소음"), ("odor_noise", "밤늦게까지 기계 소리"),
                  ("construction", "작업 시간 안내 없이 야간 공사"), ("odor_noise", "주말 아침 공사 소음")],
    },
    {
        "id": "S12", "cause": "학교 앞 횡단보도 노면 표시 마모로 운전자가 인지하지 못함",
        "radius_m": 70, "duration_days": 9, "after_rain": False,
        "items": [("pedestrian", "횡단보도 선이 거의 안 보임"), ("traffic", "차가 횡단보도 앞에서 멈추지 않음"),
                  ("road", "노면 도색이 다 지워짐"), ("pedestrian", "아이들 건널 때 아찔함")],
    },
    {
        "id": "S13", "cause": "상가 앞 보도블록 시공 불량으로 들뜸",
        "radius_m": 60, "duration_days": 15, "after_rain": False,
        "items": [("road", "보도블록이 덜컹거림"), ("road", "블록 사이가 벌어져 하이힐이 걸림"),
                  ("road", "블록 몇 개가 빠져 있음")],
    },
    {
        "id": "S14", "cause": "빗물받이 덮개(그레이팅) 파손",
        "radius_m": 40, "duration_days": 5, "after_rain": False,
        "items": [("facility", "빗물받이 철제 덮개가 깨져 있음"), ("drainage", "빗물받이 덮개가 없어 구멍이 뚫림"),
                  ("pedestrian", "덮개 틈에 발이 빠질 뻔함")],
    },
    {
        "id": "S15", "cause": "버스정류장 전기 설비 고장",
        "radius_m": 30, "duration_days": 4, "after_rain": False,
        "items": [("lighting", "정류장 조명이 꺼짐"), ("facility", "버스 도착 안내 전광판이 꺼짐"),
                  ("facility", "정류장 온열 의자가 작동 안 함")],
    },
    {
        "id": "S16", "cause": "강풍 후 신규 식재 가로수 지지대가 쓰러짐",
        "radius_m": 200, "duration_days": 2, "after_rain": False,
        "items": [("facility", "가로수 지지대가 쓰러짐"), ("pedestrian", "쓰러진 나무가 인도를 막음"),
                  ("facility", "어린 가로수가 기울어 있음")],
    },
]

# 함정 신고 → 각자 단독이 정답.
# near 가 있으면 '어려운 함정': 해당 연관 시나리오 바로 옆(같은 동네·같은 시기)에 배치되지만 원인이 다르다.
#   거리·시간·유형만으로는 구분이 어렵고 내용을 이해해야 구분된다 → Claude 판단의 효과를 측정.
# near 가 None 이면 '쉬운 함정': 표현은 비슷하지만 다른 장소·다른 시기.
DECOYS = [
    ("lighting", "새 가로등을 더 설치해 달라는 요청 (기존 가로등 고장 아님)", "S03"),
    ("lighting", "보안등이 너무 밝아 집 안으로 빛이 들어와 눈부심 (고장 아님)", "S03"),
    ("odor_noise", "식당 배기구에서 나오는 고기 굽는 냄새 (하수 냄새 아님)", "S06"),
    ("odor_noise", "이웃집 반려견이 밤에 짖는 소음 (공사 아님)", "S11"),
    ("pedestrian", "보행로에서 자전거가 과속으로 달려 위험", "S05"),
    ("pedestrian", "공유 킥보드가 인도에 방치되어 걸리적거림", "S12"),
    ("facility", "공원 음수대 물이 안 나옴", "S07"),
    ("traffic", "택시들이 정차해 손님을 기다려 혼잡", "S08"),
    ("waste", "분리수거함이 가득 차서 수거 요청", "S09"),
    ("construction", "공사 가림막에 홍보 그림을 넣어 달라는 건의", "S02"),
    ("road", "차도 한가운데 작은 포트홀 (보도 아님)", "S13"),
    ("facility", "공원 공중화장실 문 잠금장치 고장", "S10"),
    ("drainage", "보도에 물이 고여 있음", None),
    ("drainage", "빗물받이에서 물이 넘침", None),
    ("lighting", "가로등 1개가 깜빡거림", None),
    ("road", "보도블록 한 개가 깨짐", None),
    ("construction", "공사 안내판이 쓰러짐", None),
    ("traffic", "자전거 거치대 부족, 증설 요청", None),
    ("waste", "담배꽁초가 많이 버려짐", None),
    ("odor_noise", "늦은 밤 오토바이 소음", None),
]

# 단독 신고(노이즈) 유형별 개수
NOISE_COUNTS = {
    "drainage": 14, "road": 18, "pedestrian": 16, "lighting": 14, "facility": 20,
    "construction": 12, "traffic": 18, "waste": 16, "odor_noise": 14, "other": 8,
}
