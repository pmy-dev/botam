// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

async function handle(res: Response) {
  if (res.status === 401 && location.pathname.startsWith("/admin") && location.pathname !== "/admin/login") {
    location.href = `/admin/login?next=${encodeURIComponent(location.pathname + location.search)}`;
    throw new Error("로그인이 필요합니다.");
  }
  if (!res.ok) {
    let msg = `요청 실패 (${res.status})`;
    try {
      const d = await res.json();
      if (d?.detail) msg = typeof d.detail === "string" ? d.detail : msg;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return res.json();
}

const send = (method: string) => (path: string, body?: unknown): Promise<Json> =>
  fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: body instanceof FormData ? undefined : { "Content-Type": "application/json" },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  }).then(handle);

export const api = {
  get: (path: string): Promise<Json> => fetch(`/api${path}`, { credentials: "same-origin" }).then(handle),
  post: send("POST"),
  patch: send("PATCH"),
};
