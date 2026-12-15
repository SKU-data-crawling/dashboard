import { useEffect, useMemo, useState } from "react";
import { downloadRecordsCsv } from "./exportCsv";

type Area = { district: string; rows: number; detachedRows: number; mappedRows: number; concreteRoofRows: number; slateRoofRows: number };
type Demographic = { district: string; year: number; population: number; singleHouseholds: number };
type Summer = { year: number; days: number; meanDailyMax: number; daysAtLeast30: number; highest: number };
type RoofClass = "F" | "W" | "P" | "X";
type RecordRow = { district: string; legalDong: string; address: string; use: string; roof: string; area: number | null; hasGeometry: boolean; cnnRoof: RoofClass | null; cnnConfidence: number | null };
type RoofModel = { model: string; accuracy: number | null; matchedRows: number };
type PilotData = { generatedAt: string; areas: Area[]; demographics: Demographic[]; summer: Summer[]; roofModel: RoofModel | null; records: RecordRow[] };
type View = "overview" | "records" | "sources";
type Metric = "population" | "singleHouseholds";

const format = (value: number) => value.toLocaleString("ko-KR");
const colors: Record<string, string> = { "신선동": "#4a9d80", "봉래2동": "#e7a65b" };
const roofClasses: RoofClass[] = ["F", "W", "P", "X"];
const roofLabels: Record<RoofClass, string> = { F: "평지붕", W: "흰·밝은 지붕", P: "경사·강판·기와", X: "판독 불가" };
const roofNotes: Record<RoofClass, string> = { F: "쿨루프 시공 검토 대상", W: "이미 밝은 지붕 → 제외", P: "평지붕 아님 → 제외", X: "가림·그림자 → 현장 확인" };
const LOW_CONFIDENCE = 0.6;

function RoofBadge({ row }: { row: RecordRow }) {
  if (!row.cnnRoof) return <span className="status">판독 없음</span>;
  const low = row.cnnConfidence !== null && row.cnnConfidence < LOW_CONFIDENCE;
  return <span className={`roof-badge roof-${row.cnnRoof}`} title={`확신도 ${row.cnnConfidence ?? "—"}`}>{roofLabels[row.cnnRoof]}{low && <small>확인 필요</small>}</span>;
}

function RoofPanel({ data }: { data: PilotData }) {
  const model = data.roofModel;
  if (!model) return null;
  const judged = data.records.filter((row) => row.cnnRoof);
  const count = (district: string, roof: RoofClass) => judged.filter((row) => row.district === district && row.cnnRoof === roof).length;
  const low = judged.filter((row) => row.cnnConfidence !== null && row.cnnConfidence < LOW_CONFIDENCE).length;
  return <section className="panel roof-panel"><div className="panel-head"><div><span className="eyebrow">ROOF CNN</span><h2>CNN 지붕 판독 결과</h2><p>{model.model}{model.accuracy !== null && ` · 무작위 표본 정확도 ${model.accuracy.toFixed(3)}`}</p></div></div>
    <div className="roof-grid">{roofClasses.map((roof) => { const total = Object.keys(colors).reduce((sum, district) => sum + count(district, roof), 0); return <div className={`roof-card roof-${roof}`} key={roof}><span>{roof} · {roofLabels[roof]}</span><strong>{format(total)}<small>행</small></strong><p>{roofNotes[roof]}</p><div className="roof-split">{Object.keys(colors).map((district) => <span key={district}><i style={{ background: colors[district] }} />{district} {format(count(district, roof))}</span>)}</div></div>; })}</div>
    <p className="panel-footnote">표제부 {format(data.records.length)}행 중 {format(model.matchedRows)}행이 판독 결과와 연결됐습니다. 확신도 {LOW_CONFIDENCE} 미만 {format(low)}행은 '확인 필요'로 표시합니다. 판독에 쓴 정사영상과 패치 이미지는 이용 조건에 따라 이 화면에 포함하지 않습니다.</p></section>;
}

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

function Overview({ data }: { data: PilotData }) {
  const [metric, setMetric] = useState<Metric>("population");
  const total = data.areas.reduce((sum, area) => sum + area.rows, 0);
  const mapped = data.areas.reduce((sum, area) => sum + area.mappedRows, 0);
  const latest = data.demographics.filter((row) => row.year === 2024);
  const latestPopulation = latest.reduce((sum, row) => sum + row.population, 0);
  const latestSingles = latest.reduce((sum, row) => sum + row.singleHouseholds, 0);

  return <>
    <section className="hero">
      <div className="hero-copy"><span className="eyebrow light">YEONGDO PILOT · DATA OVERVIEW</span><h1>지붕을 살피기 전,<br /><em>지역 데이터를 먼저 봅니다.</em></h1><p>영도구 신선동·봉래2동 조사권역의 건축물대장, 고령 인구, 여름철 기온을 한곳에서 확인합니다.</p><span className="hero-note">자료 생성 {data.generatedAt.slice(0, 10)} · 부산광역시 영도구</span></div>
      <div className="hero-visual" aria-hidden="true"><div className="roof roof-back" /><div className="roof roof-front" /><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><span className="hero-coordinate">35°05′ N<br />129°03′ E</span></div>
    </section>

    <section className="stats-grid" aria-label="핵심 수치">
      <div className="stat-card"><span>건축물대장 표제부</span><strong>{format(total)}<small>행</small></strong><p>두 조사권역의 원본 행수</p></div>
      <div className="stat-card"><span>GIS 도형 결합</span><strong>{format(mapped)}<small>행</small></strong><p>표제부 행 기준 · {Math.round(mapped / total * 100)}%</p></div>
      <div className="stat-card"><span>2024년 고령 인구</span><strong>{format(latestPopulation)}<small>명</small></strong><p>신선동 + 봉래2동</p></div>
      <div className="stat-card"><span>2024년 고령 1인 가구</span><strong>{format(latestSingles)}<small>가구</small></strong><p>두 행정동의 집계</p></div>
    </section>

    <RoofPanel data={data} />

    <div className="content-grid">
      <section className="panel trend-panel"><div className="panel-head"><div><span className="eyebrow">DEMOGRAPHICS</span><h2>고령 인구 변화</h2><p>2015–2024년 · SGIS 행정동 통계</p></div><div className="segmented" aria-label="지표 선택"><button className={metric === "population" ? "selected" : ""} onClick={() => setMetric("population")}>고령 인구</button><button className={metric === "singleHouseholds" ? "selected" : ""} onClick={() => setMetric("singleHouseholds")}>1인 가구</button></div></div><TrendChart rows={data.demographics} metric={metric} /><div className="legend"><span><i style={{ background: colors["신선동"] }} />신선동</span><span><i style={{ background: colors["봉래2동"] }} />봉래2동</span></div></section>
      <section className="panel area-panel"><div className="panel-head"><div><span className="eyebrow">PILOT AREAS</span><h2>조사권역 비교</h2><p>법정동 기준 근사 추출</p></div></div><div className="area-list">{data.areas.map((area) => <div className="area-item" key={area.district}><div className="area-title"><div><span className="area-dot" style={{ background: colors[area.district] }} /><strong>{area.district}</strong></div><span>{format(area.rows)}행</span></div><div className="area-bar"><span style={{ width: `${area.mappedRows / area.rows * 100}%`, background: colors[area.district] }} /></div><div className="area-detail"><span>도형 결합 {format(area.mappedRows)}행</span><span>단독주택 용도 {format(area.detachedRows)}행</span></div></div>)}</div><p className="panel-footnote">표제부 행수는 고유 건물 수나 쿨루프 사업 대상 건수를 뜻하지 않습니다.</p></section>
    </div>

    <div className="content-grid bottom-grid"><section className="panel weather-panel"><div className="panel-head"><div><span className="eyebrow">SUMMER WEATHER</span><h2>영도 AWS 여름철 기온</h2><p>6–8월 관측 · 영도 관측소</p></div></div><div className="weather-years">{data.summer.map((year) => <div className="weather-year" key={year.year}><span className="weather-label">{year.year}</span><strong>{year.meanDailyMax.toFixed(1)}<small>°C</small></strong><span className="weather-sub">일 최고기온 평균</span><div className="weather-track"><span style={{ height: `${year.daysAtLeast30 / year.days * 100}%` }} /></div><span className="weather-hot">30°C 이상 {year.daysAtLeast30}일</span></div>)}</div><p className="panel-footnote">관측소 기온은 각 건물의 기온을 나타내지 않습니다.</p></section>
      <section className="panel notes-panel"><div><span className="eyebrow">HOW TO READ</span><h2>자료 해석 안내</h2><p>이 화면은 후보 선정 이전의 수집 현황입니다.</p></div><ul><li><span>01</span>건물 자료는 법정동 5개로 조사권역을 근사했습니다.</li><li><span>02</span>지붕 코드 대신 CNN 지붕 판독으로 평지붕을 가립니다. 시공 가능성은 현장 확인이 필요합니다.</li><li><span>03</span>인구 통계는 지역 집계이며 개별 건물 거주자 정보가 아닙니다.</li></ul></section></div>
  </>;
}

function Records({ data }: { data: PilotData }) {
  const [query, setQuery] = useState("");
  const [district, setDistrict] = useState("전체");
  const [geometry, setGeometry] = useState("전체");
  const [roofFilter, setRoofFilter] = useState("전체");
  const [page, setPage] = useState(1);
  const filtered = useMemo(() => data.records.filter((row) =>
    (district === "전체" || row.district === district) &&
    (geometry === "전체" || (geometry === "도형 결합" ? row.hasGeometry : !row.hasGeometry)) &&
    (roofFilter === "전체" || (roofFilter === "판독 없음" ? !row.cnnRoof : roofFilter === "확인 필요" ? row.cnnConfidence !== null && row.cnnConfidence < LOW_CONFIDENCE : row.cnnRoof === roofFilter)) &&
    (!query || [row.address, row.legalDong, row.use, row.roof].some((value) => value.toLowerCase().includes(query.toLowerCase())))),
  [data.records, district, geometry, roofFilter, query]);
  const pageSize = 15;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  return <section className="records-page"><div className="page-heading"><span className="eyebrow">BUILDING REGISTRY</span><h1>건축물대장 살펴보기</h1><p>조사권역 내 원본 기록 {format(data.records.length)}행을 검색합니다. 중복 건물과 도형이 없는 기록이 포함될 수 있습니다.</p></div><div className="records-toolbar"><label className="search-box"><span aria-hidden="true">⌕</span><input type="search" placeholder="주소, 법정동, 용도, 지붕 검색" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} /></label><div className="segmented">{["전체", "신선동", "봉래2동"].map((option) => <button key={option} className={district === option ? "selected" : ""} onClick={() => { setDistrict(option); setPage(1); }}>{option}</button>)}</div><label className="geometry-filter">GIS 상태 <select value={geometry} onChange={(event) => { setGeometry(event.target.value); setPage(1); }}><option>전체</option><option>도형 결합</option><option>도형 없음</option></select></label>{data.roofModel && <label className="geometry-filter">CNN 판독 <select value={roofFilter} onChange={(event) => { setRoofFilter(event.target.value); setPage(1); }}><option>전체</option>{roofClasses.map((roof) => <option key={roof} value={roof}>{roofLabels[roof]}</option>)}<option>확인 필요</option><option>판독 없음</option></select></label>}<button className="export-button" disabled={!filtered.length} onClick={() => downloadRecordsCsv(filtered)}>검색 결과 CSV 내려받기</button></div><div className="table-panel"><div className="table-meta">검색 결과 <strong>{format(filtered.length)}</strong>행 <span>· 표제부 기록 기준</span></div><div className="table-scroll"><table><thead><tr><th>조사권역</th><th>위치</th><th>주용도</th><th>지붕 코드</th>{data.roofModel && <th>CNN 판독</th>}<th>건축면적</th><th>GIS</th></tr></thead><tbody>{visible.map((row, index) => <tr key={`${page}-${index}`}><td><span className="district-pill">{row.district}</span></td><td><strong>{row.legalDong}</strong><small>{row.address || "주소 미기재"}</small></td><td>{row.use}</td><td>{row.roof}</td>{data.roofModel && <td><RoofBadge row={row} /></td>}<td>{row.area === null ? "—" : `${format(row.area)}㎡`}</td><td><span className={row.hasGeometry ? "status mapped" : "status"}>{row.hasGeometry ? "결합" : "도형 없음"}</span></td></tr>)}</tbody></table>{filtered.length === 0 && <div className="empty-state">검색 결과가 없습니다.</div>}</div><div className="pagination"><button disabled={page === 1} onClick={() => setPage(page - 1)}>이전</button><span>{page} / {pages}</span><button disabled={page === pages} onClick={() => setPage(page + 1)}>다음</button></div></div><p className="records-caveat">건축면적과 지붕 코드는 행정 자료의 기재값이고, CNN 판독은 정사영상 기반 추정값입니다. 실제 지붕 형상, 방수 상태, 시공 가능 면적은 현장 확인이 필요합니다.</p></section>;
}

function Sources({ data }: { data: PilotData }) {
  return <section className="sources-page"><div className="page-heading"><span className="eyebrow">DATA SOURCES</span><h1>자료 출처와 범위</h1><p>화면에 표시한 값은 데이터크롤링/영도구_시범자료와 CNN 지붕 판독 결과에서 생성했습니다.</p></div><div className="source-grid"><article><span>01 / BUILDINGS</span><h2>건축물대장 · GIS</h2><p>영도구 신선동1–3가, 봉래동4–5가의 표제부 기록을 법정동 기준으로 근사 추출했습니다.</p><strong>{format(data.records.length)}행</strong></article><article><span>02 / DEMOGRAPHICS</span><h2>SGIS 고령 인구</h2><p>신선동·봉래2동 행정동 단위 고령 인구와 고령 1인 가구의 2015–2024년 통계입니다.</p><strong>2개 동 · 10개년</strong></article><article><span>03 / WEATHER</span><h2>기상청 영도 AWS</h2><p>2024–2026년 6–8월 영도 관측소의 일 평균기온과 일 최고기온입니다.</p><strong>{format(data.summer.reduce((sum, row) => sum + row.days, 0))}일</strong></article>{data.roofModel && <article><span>04 / ROOF CNN</span><h2>CNN 지붕 판독</h2><p>국토지리정보원 정사영상(도엽 062·063)을 건물별로 잘라 CNN 3종 × 5-fold 앙상블로 판독한 결과입니다. 화면에는 판독 결과만 담고 영상은 포함하지 않습니다.</p><strong>{format(data.roofModel.matchedRows)}행 연결</strong></article>}</div><div className="method-note"><span className="eyebrow">INTERPRETATION</span><h2>확인해야 할 점</h2><p>법정동과 행정동 경계가 일부 어긋날 수 있습니다. 표제부 행수는 고유 건물 수가 아닙니다. 콘크리트 지붕 코드도 평지붕 또는 사업 적격을 증명하지 않으며, CNN 판독도 추정값이라 확신도가 낮은 건물은 현장 확인이 필요합니다. 개별 건물의 현장 조사, 행정동 경계 공간 조인, 영상 이용권한 확인 후 후보 선정이 가능합니다.</p><small>자료 생성 시각: {data.generatedAt.replace("T", " ")}</small></div></section>;
}

export default function App() {
  const [data, setData] = useState<PilotData | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("overview");
  useEffect(() => { fetch(`${import.meta.env.BASE_URL}data/pilot.json`).then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); }).then(setData).catch((reason) => setError(String(reason))); }, []);
  return <div className="app-shell"><header className="site-header"><div className="header-inner"><a className="brand" href="#overview" onClick={() => setView("overview")}><span className="brand-icon" aria-hidden="true">⌂</span><span>ROOFINDER<small>영도구 시범 조사</small></span></a><nav aria-label="주 메뉴"><button className={view === "overview" ? "active" : ""} onClick={() => setView("overview")}>현황 대시보드</button><button className={view === "records" ? "active" : ""} onClick={() => setView("records")}>건축물대장</button><button className={view === "sources" ? "active" : ""} onClick={() => setView("sources")}>자료 안내</button><a className="nav-link" href={import.meta.env.BASE_URL}>후보 지도 검토</a></nav><span className="header-badge"><i /> PILOT DATA</span></div></header><main className="container">{error ? <div className="load-state">자료를 불러오지 못했습니다: {error}</div> : !data ? <div className="load-state">자료를 불러오는 중입니다…</div> : view === "overview" ? <Overview data={data} /> : view === "records" ? <Records data={data} /> : <Sources data={data} />}</main><footer className="site-footer"><div className="container"><strong>ROOFINDER</strong><span>영도구 시범 조사 · 데이터 검토용 화면</span></div></footer></div>;
}
