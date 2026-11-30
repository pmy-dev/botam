"""개인정보 보호.

1) mask_pii: 외부 AI 로 보내거나 다른 시민에게 보여주기 전에 텍스트의 개인정보를 가린다.
   (원문은 DB 에 그대로 두고 담당 공무원만 열람)
2) blur_image: 업로드 사진의 얼굴·차량 번호판을 자동으로 흐리게 처리하고, EXIF(촬영 위치 등)를 제거한다.
   원본은 저장하지 않는다. OpenCV Haar 분류기 기반이라 놓치는 경우가 있어, 담당자 화면에 검출 수를 표시한다.
"""

import re

import cv2
import numpy as np

_PATTERNS: list[tuple[str, re.Pattern, str]] = [
    ("주민등록번호", re.compile(r"\b\d{6}\s?-\s?[1-4]\d{6}\b"), "[주민번호]"),
    ("전화번호", re.compile(r"(?<!\d)(01[016789]|0\d{1,2})[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)"), "[전화번호]"),
    ("이메일", re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+"), "[이메일]"),
    ("계좌번호", re.compile(r"(?<!\d)\d{3,6}-\d{2,6}-\d{3,8}(?!\d)"), "[계좌번호]"),
    ("동·호수", re.compile(r"\d{1,4}\s?동\s?\d{2,4}\s?호"), "[동·호수]"),
    ("호수", re.compile(r"(?<![\d동])\d{3,4}\s?호(?![가-힣])"), "[호수]"),
    # 차량번호: 번호판에 쓰이는 한글만 (동·호 등 주소 글자 오인 방지)
    ("차량번호", re.compile(r"(?<![\d가-힣])\d{2,3}\s?[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호]\s?\d{4}(?!\d)"), "[차량번호]"),
]


def mask_pii(text: str | None) -> str:
    if not text:
        return text or ""
    for _, pat, repl in _PATTERNS:
        text = pat.sub(repl, text)
    return text


def pii_found(text: str | None) -> list[str]:
    return [name for name, pat, _ in _PATTERNS if text and pat.search(text)]


_face = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
_face_profile = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_profileface.xml")
_plate = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_russian_plate_number.xml")
MAX_SIDE = 2000


def _kr_plate_candidates(gray: np.ndarray) -> list[tuple[int, int, int, int]]:
    """한국 번호판 형태 검출(보완용): 밝은 바탕의 가로로 긴 사각형 안에 어두운 글자 4~10개가 나란히 있는 영역."""
    h, w = gray.shape
    out = []
    edges = cv2.dilate(cv2.Canny(cv2.GaussianBlur(gray, (3, 3), 0), 60, 180), None, iterations=1)
    contours, _ = cv2.findContours(edges, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)  # 테두리로 사각형 판 찾기
    for cnt in contours:
        peri = cv2.arcLength(cnt, True)
        if len(cv2.approxPolyDP(cnt, 0.04 * peri, True)) not in (4, 5, 6):
            continue
        x, y, bw, bh = cv2.boundingRect(cnt)
        if bh < 12 or not (1.7 <= bw / bh <= 6.0) or not (0.0004 * w * h <= bw * bh <= 0.06 * w * h):
            continue
        if cv2.contourArea(cnt) / (bw * bh) < 0.75:  # 직사각형에 가까워야 함
            continue
        roi = gray[y + 2:y + bh - 2, x + 2:x + bw - 2]
        if roi.size == 0 or roi.mean() < 100:  # 번호판 바탕은 밝음 (흰색·노란색·녹색 판 모두 글자보다 밝음)
            continue
        _, chars = cv2.threshold(roi, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)
        _, _, stats, _ = cv2.connectedComponentsWithStats(chars)
        rh, rw = roi.shape
        glyphs = [s for s in stats[1:] if 0.2 * rh <= s[3] <= 0.9 * rh and s[2] <= 0.35 * rw and s[4] >= 8]
        if 4 <= len(glyphs) <= 12 and not any(abs(x - o[0]) < bw // 3 and abs(y - o[1]) < bh // 2 for o in out):
            out.append((x, y, bw, bh))
    return out


def blur_image(data: bytes, ext: str) -> tuple[bytes, dict]:
    """이미지 바이트 → (가림 처리된 바이트, {faces, plates}). 재인코딩으로 EXIF 메타데이터도 제거된다."""
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("이미지를 읽을 수 없습니다.")
    h, w = img.shape[:2]
    if max(h, w) > MAX_SIDE:  # 저장 용량·처리 시간 제한
        s = MAX_SIDE / max(h, w)
        img = cv2.resize(img, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    gray = cv2.equalizeHist(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))
    min_side = max(24, min(img.shape[:2]) // 40)
    faces = list(_face.detectMultiScale(gray, 1.1, 5, minSize=(min_side, min_side)))
    faces += list(_face_profile.detectMultiScale(gray, 1.1, 5, minSize=(min_side, min_side)))
    plates = list(_plate.detectMultiScale(gray, 1.1, 4, minSize=(min_side * 2, min_side // 2)))
    plates += [p for p in _kr_plate_candidates(gray)
               if not any(abs(p[0] - q[0]) < p[2] // 2 and abs(p[1] - q[1]) < p[3] for q in plates)]
    for (x, y, bw, bh) in faces + plates:
        pad = int(0.15 * max(bw, bh))
        x0, y0 = max(0, x - pad), max(0, y - pad)
        x1, y1 = min(img.shape[1], x + bw + pad), min(img.shape[0], y + bh + pad)
        roi = img[y0:y1, x0:x1]
        k = max(15, (max(bw, bh) // 3) | 1)
        img[y0:y1, x0:x1] = cv2.GaussianBlur(roi, (k, k), 0)
    enc_ext = ".png" if ext == ".png" else ".jpg"
    ok, buf = cv2.imencode(enc_ext, img, [cv2.IMWRITE_JPEG_QUALITY, 88] if enc_ext == ".jpg" else [])
    if not ok:
        raise ValueError("이미지 저장 실패")
    return buf.tobytes(), {"faces": len(faces), "plates": len(plates)}
