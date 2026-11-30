// CITY SIGNAL 시민 앱 서비스 워커: 앱 화면을 캐시해 홈 화면 설치·빠른 실행·오프라인 안내를 지원
const CACHE = "citysignal-v1";
const SHELL = ["/citizen", "/icon.svg", "/manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // 신고·조회 데이터는 항상 서버에서 (캐시하지 않음)
  if (e.request.mode === "navigate") {
    // 화면 이동: 네트워크 우선, 실패하면 캐시된 앱 화면
    e.respondWith(fetch(e.request).catch(() => caches.match("/citizen")));
    return;
  }
  // 정적 파일: 캐시 우선 후 갱신
  e.respondWith(caches.match(e.request).then((hit) => {
    const net = fetch(e.request).then((res) => {
      if (res.ok) caches.open(CACHE).then((c) => c.put(e.request, res.clone()));
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
