# CITY SIGNAL AI

**흩어진 시민 신고에서 도시문제의 신호를 먼저 찾는 AI 도시행정 플랫폼**

2026 국가시범도시 AI 아이디어·기술 공모전 출품작입니다. 서비스 분야는 5-2 데이터 기반 업무 자동화 및 AI 정책 수요 분석 중심의 도시 행정 전환(AX)이고, 적용 대상은 부산 에코델타시티입니다.

> 시제품의 신고·업무 데이터는 모두 **가상 데이터**입니다. 기상청 단기예보, 부산광역시 민원 통계 OpenAPI, VWorld 지도는 실제 API와 연동합니다.

<p>
  <img src="screenshots/admin-02-map.png" width="64%" alt="지도관제" />
  <img src="screenshots/citizen-01-home.png" width="18%" alt="시민 홈" />
</p>

## 무엇을 해결하나요

"산책로에 물이 안 빠져요", "자전거도로가 미끄러워요", "벤치가 잠겼어요"처럼 같은 원인에서 나온 신고는 유형도, 접수 창구도, 담당 부서도 서로 다른 경우가 많습니다. 그래서 각각 처리되고, 저지대 배수 불량 같은 근본 원인은 늦게 발견됩니다.

CITY SIGNAL AI는 신고의 **의미·위치·시간**을 비교해 같은 원인일 가능성이 있는 신고를 묶습니다. 묶은 결과는 **'잠재 문제 후보'**로 제시하고 근거·위험도·점검 항목을 함께 보여 줍니다. **최종 판단은 담당자가 합니다.**

## 시연 영상과 자료

| 자료 | 파일 |
|---|---|
| 시연 영상 (2분 27초) | [`screenshots/CITY_SIGNAL_AI_시연영상.mp4`](screenshots/CITY_SIGNAL_AI_시연영상.mp4) |
| 화면 설계·시제품 화면 모음 | [`screenshots/CITY_SIGNAL_AI_화면설계_시제품.pdf`](screenshots/CITY_SIGNAL_AI_화면설계_시제품.pdf) |
| 기술·적용 계획서 작성안 | [`docs/기술적용계획서_작성안.md`](docs/기술적용계획서_작성안.md) |
| 시스템 구성도 / AI 분석 흐름도 | [`docs/figures/`](docs/figures/) |

## 주요 기능

### 시민 신고 웹앱 (PWA)
- 회원가입 없이 4단계로 신고합니다: 불편 유형 → 위치 확인 → 내용·사진 → 확인·동의
  - 스마트폴·게시판 QR로 열면 위치가 자동으로 들어갑니다.
- 작성하는 동안 근처의 비슷한 신고를 안내하고 **'나도 겪었어요'**로 합류할 수 있습니다. 중복 신고가 줄어듭니다.
- 접수번호와 비밀번호로 처리 단계, 담당 부서 회신, 알림 내역을 조회합니다. 현장 점검 전에는 신고 취소와 사진 보완이 가능합니다.
- 개인정보 보호
  - 사진 속 얼굴·번호판을 자동으로 흐리게 처리하고 EXIF를 삭제합니다.
  - 본문의 전화번호 등은 AI 분석 전에 가립니다.
  - 연락처는 암호화해 저장하고 처리 완료 1년 뒤 파기합니다.

### 관리자 대시보드
| 영역 | 내용 |
|---|---|
| 통합현황 · 지도관제 | 신고·이상징후·조치 현황, 위험도별 경보, 전체 화면 지도와 선택 이상징후 상세 |
| 신고관리 · AI 분석결과 | 신고 목록·상세, AI 구조화 결과, 연관 판단 내역 |
| 이상징후 · 위험도 · 대응권고 | 연결 근거(거리·시간·AI 판단 이유), 요인별 위험도 점수, 원인 추정·점검 항목·담당 부서 |
| 관리자 판단 | 연관 인정·오탐 처리·연결 해제·그룹 병합·분리. 판단은 이후 재분석보다 우선합니다. |
| 업무처리 · 분석이력 | 현장 점검 배정·체크리스트·시민 회신, AI와 사람의 모든 판단 이력 |
| 분석 도구 | 부산 민원 동향(실데이터), 강수 예보 기반 선제 점검, 정책 수요 리포트 |
| 연계·보안 | GeoJSON/CSV 내보내기(디지털트윈 연계), 감사 로그, 보존기간 파기, 역할 권한 |

<p>
  <img src="screenshots/admin-07-cluster-detail.png" width="49%" alt="이상징후 상세" />
  <img src="screenshots/admin-01-overview.png" width="49%" alt="통합현황" />
</p>

## AI 연관 분석 엔진

<img src="docs/figures/구성도_AI흐름.png" alt="AI 분석 흐름" />

1. **구조화:** 개인정보를 가린 뒤 LLM이 신고를 유형·시설·증상·위험 요소로 정리합니다.
2. **후보 선정:** 400m·14일 이내이고 같은 원인일 수 있는 유형 조합인 신고 쌍만 고릅니다. 각 쌍은 규칙 점수를 받습니다.
   - 규칙 점수 = 의미 유사도 0.45 + 거리 0.20 + 시간 0.15 + 유형 호환 0.20
   - 의미 유사도는 텍스트 임베딩(pgvector)으로 계산합니다.
3. **AI 판단:** 규칙 점수가 0.5 이상인 쌍만 LLM이 공통 원인 가능성과 근거를 판단합니다. 그래서 비용이 적게 듭니다.
   - '연관 있음'이고 확신도가 0.6 이상이면 연결합니다.
   - 한 쌍으로만 이어진 신고는 0.75 이상일 때만 남깁니다.
4. **그룹·위험도·권고:** 연결된 신고를 이상징후 그룹으로 묶습니다. 위험도(0~100)와 원인 추정, 점검 항목, 담당 부서를 제시합니다.

### 성능 (가상 신고 236건, 정답 라벨 기준)

| 방식 | 정밀도 | 재현율 | F1 | 원인이 다른 인접 신고 오연결 |
|---|---|---|---|---|
| 규칙 점수만 (임계값 0.60) | 0.71 | 0.93 | 0.81 | 10 / 12 |
| **규칙 + LLM 판단 (최종)** | **1.00** | **0.88** | **0.94** | **0 / 12** |

- 16개 시나리오를 모두 찾았습니다(16/16).
- 기준값 0.75는 같은 데이터로 조정한 값입니다. 실제 시민 신고로는 아직 검증하지 않았고, 실증 단계에서 다시 측정합니다.
- 시연 중 새로 접수된 신고가 무관한 악취 신고와 잘못 묶인 사례(AI 연관 78%)가 실제로 있었습니다. 이런 오판은 담당자가 연결을 해제해 바로잡고, 그 판단은 이후 재분석보다 우선합니다.

## 기술 스택

- **백엔드:** FastAPI, SQLAlchemy 2, PostgreSQL 17 + PostGIS + pgvector, OpenCV(사진 가림), cryptography(연락처 암호화)
- **AI:** OpenAI `gpt-5.4-mini`(분석, 기본) 또는 Claude(`LLM_PROVIDER=anthropic`), `text-embedding-3-small`. 키가 없으면 규칙 기반 mock 모드로 동작합니다.
- **프론트엔드:** React 18, Vite 6, Tailwind CSS v4, react-leaflet + VWorld WMTS, Recharts. 디자인은 Material 3 톤(관리자)과 친근한 공공 서비스 톤(시민)을 따릅니다.
- **자료 생성:** Playwright(스크린샷·PDF·시연 영상 자동 생성), ffmpeg-static

<img src="docs/figures/구성도_시스템.png" alt="시스템 구성도" />

## 실행 방법

필요한 것: Docker Desktop, Node.js 18 이상

```bash
# 1) 환경 변수 (키가 비어 있으면 mock 모드로 동작)
cp .env.example .env

# 2) DB + API 서버 (DB는 호스트 5433, API는 8000 포트)
docker compose up -d --build

# 3) 가상 데이터 적재·분석 → 분석 이력·시연 업무 생성 → 성능 평가
docker compose exec api python -m seed.load
docker compose exec api python -m seed.history
docker compose exec api python -m seed.evaluate

# 4) 웹 (http://localhost:5173)
cd frontend
npm install
npm run dev
```

- 시민 앱: http://localhost:5173/citizen
- 관리자: http://localhost:5173/admin
  - 시연 계정: `admin`, 담당자 `staff1`~`staff9`
  - 비밀번호는 `backend/app/auth.py`의 `DEMO_PASSWORD`입니다.
  - 시연 전용 값이므로 외부에 배포할 때는 반드시 바꿔야 합니다.
- 제출 자료 재생성 (개발 서버와 API가 실행 중이어야 합니다)
  - `npm run screenshot`: 화면 촬영
  - `node scripts/make-pdf.mjs`: 화면 PDF
  - `npm run video`: 시연 영상

## 폴더 구조

```
backend/app        API (routers), AI 엔진 (services/linking.py), LLM 연동 (llm/), 개인정보 보호 (services/privacy.py)
backend/seed       가상 데이터 생성·적재·평가, 분석 이력 재구성
frontend/src       citizen/ 시민 웹앱, admin/ 관리자 대시보드
frontend/scripts   스크린샷·PDF·시연 영상·구성도 자동 생성
docs               기획서, 기술·적용 계획서 작성안, 구성도
screenshots        제출용 화면·PDF·시연 영상
```

## 한계와 다음 단계

- 실제 시민 신고로는 검증하지 않았습니다. 실증 단계에서 정밀도·재현율과 담당자 '연관 인정' 비율을 다시 측정합니다.
- 한국 번호판 자동 가림은 합성 이미지로만 시험했습니다. 실제 사진으로 성능을 측정할 예정입니다.
- 문자·알림톡은 모의 발송입니다. 요청 제한은 서버 메모리 방식이라 운영 시 Redis 등으로 교체해야 합니다.

---
제안사: 트레넷(TreNet) · 부산광역시
