import { useEffect, useMemo, useState } from "react";

type Area = { district: string; rows: number; detachedRows: number; mappedRows: number; concreteRoofRows: number; slateRoofRows: number };
type Demographic = { district: string; year: number; population: number; singleHouseholds: number };
type Summer = { year: number; days: number; meanDailyMax: number; daysAtLeast30: number; highest: number };
type RecordRow = { district: string; legalDong: string; address: string; use: string; roof: string; area: number | null; hasGeometry: boolean };
type PilotData = { generatedAt: string; areas: Area[]; demographics: Demographic[]; summer: Summer[]; records: RecordRow[] };
type View = "overview" | "records" | "sources";
type Metric = "population" | "singleHouseholds";

const format = (value: number) => value.toLocaleString("ko-KR");
const colors: Record<string, string> = { "신선동": "#4a9d80", "봉래2동": "#e7a65b" };

export default function App() {
  const [data, setData] = useState<PilotData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/pilot.json`)
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
      .then(setData)
      .catch((reason) => setError(String(reason)));
  }, []);
  return <main className="start-page">
    <span className="start-label">ROOFINDER · YEONGDO PILOT</span>
    <h1>영도구 시범 조사</h1>
    <p>{error ? `자료를 불러오지 못했습니다: ${error}` : data ? `건축물대장 ${format(data.records.length)}행을 불러왔습니다.` : "자료를 불러오는 중입니다…"}</p>
  </main>;
}
