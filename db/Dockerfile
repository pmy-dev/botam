# pgvector(임베딩 유사도 검색) 이미지에 PostGIS(공간 분석)를 추가한 DB 이미지
FROM pgvector/pgvector:pg17
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-17-postgis-3 \
 && rm -rf /var/lib/apt/lists/*
