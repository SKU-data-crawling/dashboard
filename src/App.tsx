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

function TrendChart({ rows, metric }: { rows: Demographic[]; metric: Metric }) {
  const years = [...new Set(rows.map((row) => row.year))].sort();
  const values = rows.map((row) => row[metric]);
  const min = Math.floor(Math.min(...values) * 0.9 / 100) * 100;
  const max = Math.ceil(Math.max(...values) * 1.06 / 100) * 100;
  const x = (year: number) => 56 + (year - years[0]) * (656 / (years.length - 1));
  const y = (value: number) => 252 - ((value - min) / (max - min)) * 206;
  const ticks = [0, 1, 2, 3].map((step) => min + ((max - min) * step) / 3);

  return <div className="chart-scroll"><svg className="trend-chart" viewBox="0 0 770 292" role="img" aria-label={`2015년부터 2024년까지 신선동과 봉래2동의 ${metric === "population" ? "고령 인구" : "고령 1인 가구"} 추이`}>
    {ticks.map((tick) => <g key={tick}><line x1="56" y1={y(tick)} x2="712" y2={y(tick)} className="grid-line" /><text x="43" y={y(tick) + 4} textAnchor="end" className="axis-label">{format(Math.round(tick))}</text></g>)}
    {years.filter((year) => year === years[0] || year === years[years.length - 1] || year % 2 === 0).map((year) => <text key={year} x={x(year)} y="279" textAnchor="middle" className="axis-label">{year}</text>)}
    {Object.keys(colors).map((district) => {
      const line = rows.filter((row) => row.district === district).sort((a, b) => a.year - b.year);
      return <g key={district}>
        <polyline points={line.map((row) => `${x(row.year)},${y(row[metric])}`).join(" ")} fill="none" stroke={colors[district]} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        {line.map((row) => <circle key={row.year} cx={x(row.year)} cy={y(row[metric])} r={row.year === years[years.length - 1] ? 5 : 3} fill={colors[district]} stroke="#fff" strokeWidth="2"><title>{district} {row.year}년: {format(row[metric])}</title></circle>)}
      </g>;
    })}
  </svg></div>;
}

export default function App() {
  const [data, setData] = useState<PilotData | null>(null);
  const [metric, setMetric] = useState<Metric>("population");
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
    {data && <section><h2>고령 인구 변화</h2><button onClick={() => setMetric("population")}>고령 인구</button><button onClick={() => setMetric("singleHouseholds")}>고령 1인 가구</button><TrendChart rows={data.demographics} metric={metric} /></section>}
  </main>;
}
