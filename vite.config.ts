import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 첫 화면(index.html)은 후보 건물 지도 검토, pilot.html은 시범 수집자료 대시보드입니다.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
  build: { rollupOptions: { input: { main: "index.html", pilot: "pilot.html" } } },
});
