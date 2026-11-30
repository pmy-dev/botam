import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";

// 루트 .env 의 VWORLD_KEY 를 지도 타일용으로 전달 (VWorld 키는 브라우저 사용을 전제로 도메인 제한이 걸린 키)
function vworldKey(): string {
  try {
    const m = readFileSync("../.env", "utf8").match(/^VWORLD_KEY=(.*)$/m);
    return m ? m[1].trim() : "";
  } catch {
    return "";
  }
}

export default defineConfig(({ mode }) => {
  loadEnv(mode, process.cwd());
  return {
    plugins: [react(), tailwindcss()],
    define: { __VWORLD_KEY__: JSON.stringify(vworldKey()) },
    server: {
      port: 5173,
      proxy: { "/api": "http://localhost:8000" },
    },
  };
});
