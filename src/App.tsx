import { useEffect, useMemo, useState } from "react";
import { CandidateCard } from "./components/CandidateCard";
import { MapView } from "./components/MapView";
import { CandidateList, FilterBar, SeniorView, SensitivityView, WeightPanel, type Filters } from "./components/Panels";
import { normalize, rankAll } from "./lib/scoring";
import { assignCandidateTiers } from "./lib/candidateTiers";
import type { Bundle, CrawlResponse, ReviewRecord, ReviewStatus, Scored, SeniorCenter, Weights } from "./types";

type Tab = "map" | "senior" | "sens";

export default function App() {
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const [tab, setTab] = useState<Tab>("map");
  const [weights, setWeights] = useState<Weights | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showSeniors, setShowSeniors] = useState(true);
  const [focusSenior, setFocusSenior] = useState<SeniorCenter | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSelectedId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [filters, setFilters] = useState<Filters>({
    tiers: new Set([1, 2, 3]), hideExcluded: true, onlyComplete: false, query: "",
  });

  useEffect(() => {
    fetch("/api/bundle")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then(async (b: Bundle) => {
        setBackendConnected(true);
        // 크롤링 원본(경로당)은 백엔드가 data/raw 에서 직접 읽어 준다. 실패하면 bundle 값을 그대로 쓴다.
        const crawl = await fetch("/api/crawl/senior-centers")
          .then((r) => (r.ok ? r.json() as Promise<CrawlResponse> : null)).catch(() => null);
        return crawl ? { ...b, senior_centers: crawl.centers, crawl_stats: crawl.stats } : b;
      })
      .catch(() => fetch(`${import.meta.env.BASE_URL}data/bundle.json`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`)))))
      .then((b: Bundle) => { setBundle(b); setWeights(b.meta.weights); })
      .catch((e) => setError(String(e)));
  }, []);

  const props = useMemo(() => bundle?.buildings.features.map((f) => f.properties) ?? [], [bundle]);
  const ranked = useMemo<Scored[]>(() => (weights ? assignCandidateTiers(rankAll(props, weights)) : []), [props, weights]);
  const byId = useMemo(() => new Map(ranked.map((s) => [s.bld_id, s])), [ranked]);
  const topN = bundle?.meta.top_n ?? 50;
  const topIds = useMemo(
    () => new Set(ranked.filter((s) => s.candidate_rank !== null && s.candidate_rank !== undefined && s.candidate_rank <= topN).map((s) => s.bld_id)), [ranked, topN]);

  const visible = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    return ranked.filter((s) =>
      (s.candidate_tier === null || s.candidate_tier === undefined || filters.tiers.has(s.candidate_tier)) &&
      !(filters.hideExcluded && s.exclude_reason) &&
      !(filters.onlyComplete && s.missing.length) &&
      (!q || [s.bld_id, s.mainPurpsCdNm, s.adm_nm].some((v) => v?.toLowerCase().includes(q))));
  }, [ranked, filters]);
  const visibleIds = useMemo(() => new Set(visible.map((s) => s.bld_id)), [visible]);
  const features = useMemo(
    () => bundle?.buildings.features.filter((f) => visibleIds.has(f.properties.bld_id)) ?? [], [bundle, visibleIds]);

  const saveReview = async (bldId: string, status: ReviewStatus, note: string) => {
    if (!backendConnected) throw new Error("FastAPI 서버가 연결되지 않았습니다");
    const response = await fetch(`/api/buildings/${encodeURIComponent(bldId)}/review`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, note }),
    });
    if (!response.ok) throw new Error(`저장 실패 (${response.status})`);
    const saved = await response.json() as ReviewRecord;
    setBundle((old) => old && ({ ...old, buildings: { ...old.buildings,
      features: old.buildings.features.map((f) => f.properties.bld_id === bldId
        ? { ...f, properties: { ...f.properties, review_status: saved.status,
            review_note: saved.note, review_updated_at: saved.updated_at } } : f),
    } }));
  };

  if (error) return <div className="center">지도 데이터를 불러오지 못했습니다 ({error}).<br />FastAPI 서버와 <code>coolroof export-web</code> 산출물을 확인하세요.</div>;
  if (!bundle || !weights) return <div className="center">불러오는 중…</div>;

  const live = ranked.filter((s) => !s.exclude_reason);
  const reviewed = live.filter((s) => s.review_status && s.review_status !== "unreviewed").length;
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const m = bundle.meta;

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden="true">▦</span>
          <div>
            <span className="eyebrow">BUSAN COOL ROOF</span>
            <h1>후보 건물 검토</h1>
          </div>
          {m.is_demo && <span className="demo" title="건물·점수는 화면 시연용 합성 데이터입니다. 경로당은 실제 수집 결과입니다.">DEMO · 합성 건물</span>}
        </div>
        <nav className="tabs" aria-label="주 메뉴">
          {([["map", "지도 검토"], ["senior", "자료 현황"], ["sens", "분석 기준"]] as [Tab, string][]).map(([k, l]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
          ))}
          <a className="tab-link" href={`${import.meta.env.BASE_URL}pilot.html`}>시범 수집자료</a>
        </nav>
        <div className="header-status"><span className="status-dot" />{backendConnected ? "백엔드 연결 · 검토 기록 저장" : "읽기 전용 · 백엔드 미연결"}</div>
      </header>

      <div className="overview">
        <div className="overview-title">
          <span className="eyebrow">PILOT AREA · YEONGDO</span>
          <h2>신선동 · 봉래2동</h2>
          <p>{m.image_date ? `분석 영상 ${m.image_date}` : "분석용 정사영상 미확보"} <span>·</span> 데이터 갱신 {m.generated_at.replace("T", " ")}</p>
        </div>
        <div className="kpis">
          <div className="kpi"><span>검토 후보</span><strong>{live.length.toLocaleString()}</strong></div>
          <div className="kpi"><span>1순위 현장 검토</span><strong>{live.filter((s) => s.candidate_tier === 1).length.toLocaleString()}</strong></div>
          <div className="kpi"><span>3순위 재확인</span><strong>{live.filter((s) => s.candidate_tier === 3).length.toLocaleString()}</strong></div>
          <div className="kpi progress" title="검토 상태를 저장한 건물 수">
            <span>검토 기록</span><strong>{reviewed.toLocaleString()} <small className="muted small">/ {live.length.toLocaleString()}</small></strong>
            <div className="meter"><div style={{ width: `${live.length ? (reviewed / live.length) * 100 : 0}%` }} /></div>
          </div>
        </div>
      </div>

      {tab === "map" && (
        <main className="main">
          <div className="side">
            <div className="side-head"><span className="eyebrow">REVIEW QUEUE</span><h2>쿨루프 후보 검토</h2><p>1·2·3순위는 대장 기반 예비 검토 순서입니다.</p></div>
            <FilterBar f={filters} onChange={setFilters} />
            <WeightPanel weights={weights} base={m.weights} onChange={setWeights} />
            <div className="list-head">
              <span>검색 결과 <strong>{visible.length.toLocaleString()}</strong>건 <small>· 목록 최대 300건</small></span>
              {bundle.senior_centers.length > 0 && <label className="check"><input type="checkbox" checked={showSeniors} onChange={(e) => setShowSeniors(e.target.checked)} />경로당</label>}
            </div>
            <CandidateList items={visible} selectedId={selectedId} onSelect={setSelectedId} />
          </div>
          <div className="map-wrap">
            <MapView features={features} scored={byId} topIds={topIds} seniors={bundle.senior_centers}
              showSeniors={showSeniors} selectedId={selectedId} focusSenior={focusSenior}
              onSelect={(id) => { setFocusSenior(null); setSelectedId(id); }} />
            {selected && <CandidateCard key={selected.bld_id} s={selected} weights={normalize(weights)}
              canSave={backendConnected} onSaveReview={saveReview} onClose={() => setSelectedId(null)} />}
          </div>
        </main>
      )}
      {tab === "senior" && <SeniorView bundle={bundle} onLocate={(s) => {
        setSelectedId(null); setShowSeniors(true); setFocusSenior(s); setTab("map");
      }} />}
      {tab === "sens" && <SensitivityView items={props} weights={weights} topN={topN} delta={m.sensitivity} />}
    </div>
  );
}
