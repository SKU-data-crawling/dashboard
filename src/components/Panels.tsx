import { useMemo } from "react";
import { weightSensitivity } from "../lib/scoring";
import { COMPONENTS, COMPONENT_LABEL, type Bundle, type BuildingProps, type CandidateTier, type Scored, type SeniorCenter, type Weights } from "../types";
import { TIER_COLOR } from "./MapView";

export function WeightPanel({ weights, base, onChange }: { weights: Weights; base: Weights; onChange: (w: Weights) => void }) {
  const tot = COMPONENTS.reduce((s, c) => s + weights[c], 0) || 1;
  return (
    <details className="panel weight-panel">
      <summary><span>평가 가중치</span><span className="muted small">조정하기</span></summary>
      <div className="panel-head"><p className="muted small">후보 순위 시뮬레이션</p><button className="link" onClick={() => onChange(base)}>기본값 복원</button></div>
      {COMPONENTS.map((c) => (
        <label key={c} className="slider">
          <span>{COMPONENT_LABEL[c]}</span>
          <input type="range" min={0} max={1} step={0.01} value={weights[c]}
            onChange={(e) => onChange({ ...weights, [c]: Number(e.target.value) })} />
          <span className="num">{(weights[c] / tot).toFixed(2)}</span>
        </label>
      ))}
      <p className="muted small">참고 종합점수용 가중치입니다. 지도 1·2·3순위에는 반영되지 않습니다.</p>
    </details>
  );
}

export interface Filters { tiers: Set<CandidateTier>; hideExcluded: boolean; onlyComplete: boolean; query: string }

export function FilterBar({ f, onChange }: { f: Filters; onChange: (f: Filters) => void }) {
  const toggle = (tier: CandidateTier) => {
    const s = new Set(f.tiers);
    s.has(tier) ? s.delete(tier) : s.add(tier);
    onChange({ ...f, tiers: s });
  };
  return (
    <div className="filters">
      <label className="field-label" htmlFor="building-search">후보 검색</label>
      <div className="search-wrap">
        <input id="building-search" className="search" placeholder="건물 ID, 용도, 행정동" value={f.query}
          onChange={(e) => onChange({ ...f, query: e.target.value })} />
        {f.query && <button type="button" className="search-clear" aria-label="검색어 지우기" onClick={() => onChange({ ...f, query: "" })}>✕</button>}
      </div>
      <span className="field-label">후보 검토 순위</span>
      <div className="chips">
        {([1, 2, 3] as CandidateTier[]).map((tier) => (
          <button key={tier} type="button" aria-pressed={f.tiers.has(tier)} className={`chip ${f.tiers.has(tier) ? "on" : ""}`} onClick={() => toggle(tier)}
            style={f.tiers.has(tier) ? { background: TIER_COLOR[tier], borderColor: TIER_COLOR[tier] } : {}}>
            {tier}순위
          </button>
        ))}
      </div>
      <div className="filter-options">
        <label className="check"><input type="checkbox" checked={f.hideExcluded}
          onChange={(e) => onChange({ ...f, hideExcluded: e.target.checked })} />제외 숨김</label>
        <label className="check"><input type="checkbox" checked={f.onlyComplete}
          onChange={(e) => onChange({ ...f, onlyComplete: e.target.checked })} />결측 없음만</label>
      </div>
    </div>
  );
}

const REVIEW_LABEL: Record<string, string> = { needs_visit: "현장 확인", candidate: "후보 유지", excluded: "검토 제외" };

export function CandidateList({ items, selectedId, onSelect }: { items: Scored[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <ol className="list">
      {items.slice(0, 300).map((s) => (
        <li key={s.bld_id} className={s.bld_id === selectedId ? "sel" : ""}>
          <button type="button" className="candidate-row" onClick={() => onSelect(s.bld_id)} aria-current={s.bld_id === selectedId ? "true" : undefined}>
            <span className="rank">{s.candidate_rank ?? "–"}</span>
            <span className="dot" style={{ background: s.exclude_reason ? "#94a3b8" : TIER_COLOR[s.candidate_tier ?? 3] }} title={`${s.candidate_tier ?? "–"}순위 후보`} />
            <span className="li-main">
              <b>{s.bld_id}</b>
              <span className="muted small">{s.candidate_tier ?? "–"}순위 · {s.mainPurpsCdNm ?? "용도 미상"} · {s.adm_nm ?? ""}
                {s.review_status && s.review_status !== "unreviewed" && <span className={`review-tag ${s.review_status}`}>{REVIEW_LABEL[s.review_status]}</span>}</span>
            </span>
            <span className="li-score">
              {s.exclude_reason ? <span className="muted small">제외</span>
                : <>{s.score !== null ? s.score.toFixed(1)
                  : <span title="결측 항목이 있어 범위로 표시">{s.score_low.toFixed(0)}~{s.score_high.toFixed(0)}</span>}<small>참고점수</small></>}
            </span>
          </button>
        </li>
      ))}
      {items.length === 0 && <li className="empty-list">조건에 맞는 건물이 없습니다.<br /><span>검색어나 필터를 바꿔 보세요.</span></li>}
    </ol>
  );
}

export function SensitivityView({ items, weights, topN, delta }: { items: BuildingProps[]; weights: Weights; topN: number; delta: number }) {
  const rows = useMemo(() => weightSensitivity(items, weights, topN, delta), [items, weights, topN, delta]);
  return (
    <div className="page">
      <div className="page-title"><span className="eyebrow">ANALYSIS</span><h2>분석 기준과 참고 점수</h2></div>
      <section className="method-card">
        <h3>후보 검토 순위 1·2·3 기준</h3>
        <p>대장상 평지붕으로 추정되고 물리·지역 점수가 있는 건물만 두 점수(기본 가중치 0.40 : 0.35)로 정렬합니다. 상위 1/3은 1순위, 중간 1/3은 2순위, 나머지와 평지붕 미확인 건물은 3순위입니다. 자료 일치도 A/B/C와 기시공 여부 결측값은 순위 계산에 넣지 않습니다.</p>
        <p>이는 현장 조사 순서를 위한 예비 구분입니다. 사진 속 지붕 경계·실제 도포 면적·지원 자격은 확인되지 않았습니다.</p>
      </section>
      <p className="muted">아래 표는 별도 참고 종합점수의 민감도입니다. 각 가중치를 ±{delta * 100}% 바꾸거나 항목을 뺐을 때 참고 점수 Top {topN}이 얼마나 바뀌는지 보여줍니다. 지도 1·2·3순위 기준은 위 설명대로 고정됩니다.</p>
      <table className="tbl">
        <thead><tr><th>항목</th><th>+{delta * 100}%</th><th>−{delta * 100}%</th><th>제외</th></tr></thead>
        <tbody>
          {COMPONENTS.map((c) => (
            <tr key={c}>
              <td>{COMPONENT_LABEL[c]}</td>
              {rows.filter((r) => r.component === c).map((r) => (
                <td key={r.change}>
                  <div className="cell-bar"><div style={{ width: `${r.turnover * 100}%` }} /></div>
                  {(r.turnover * 100).toFixed(0)}%
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SeniorView({ bundle, onLocate }: { bundle: Bundle; onLocate: (s: SeniorCenter) => void }) {
  const st = bundle.crawl_stats;
  const s = bundle.senior_centers;
  return (
    <div className="page">
      <div className="page-title"><span className="eyebrow">DATA STATUS</span><h2>경로당 수집 현황</h2></div>
      <p className="muted">부산시 빅데이터웨이브「지도 기반 데이터」→ 공공데이터 지도 → 사회복지 → 경로당 현황. Playwright로 지도 칸을 이동하며 지점을 클릭해 정보창을 수집했습니다.</p>
      {st && (
        <div className="stats">
          <Stat label="탐색 칸" v={st.cells} sub={`지점 있는 칸 ${st.cells_with_points}`} />
          <Stat label="클릭" v={st.clicked} />
          <Stat label="수집 성공" v={st.ok} />
          <Stat label="중복" v={st.dup} sub="인접 칸 겹침·동일 좌표" />
          <Stat label="정보창 누락" v={st.no_popup} />
          <Stat label="고유 시설" v={s.length} sub={`대상 구 ${s.filter((x) => x.in_target_gu).length}곳`} />
        </div>
      )}
      {s.length > 0 && s.every((x) => !x.address?.includes("영도구")) && (
        <p className="notice">현재 수집 자료는 크롤러 시험 지역(사하구)입니다. 분석 대상인 영도구 신선동·봉래2동과 위치가 다르므로, 행을 누르면 지도가 해당 경로당 위치로 이동합니다.</p>
      )}
      {bundle.senior_compare && (
        <p>공공 CSV 대조: {Object.entries(bundle.senior_compare).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
      )}
      {s.length === 0 && <div className="empty-state"><strong>표시할 경로당이 없습니다</strong><span>현재 신선동·봉래2동 범위로 확인된 경로당 데이터가 없습니다.</span></div>}
      {s.length > 0 && <table className="tbl">
        <thead><tr><th>#</th><th>시설명</th><th>주소</th><th>전화번호</th><th>좌표</th><th>건물 결합</th><th /></tr></thead>
        <tbody>
          {s.map((x, i) => (
            <tr key={x.facility_key ?? i} className={`clickable ${x.in_target_gu === false ? "dim" : ""}`}
              tabIndex={0} onClick={() => onLocate(x)} onKeyDown={(e) => { if (e.key === "Enter") onLocate(x); }}>
              <td>{i + 1}</td><td>{x.name ?? "–"}</td><td>{x.address ?? "–"}</td><td className="mono small">{x.phone ?? "–"}</td>
              <td className="mono small">{x.lat.toFixed(5)}, {x.lon.toFixed(5)}</td>
              <td>{x.fac_match ?? <span className="muted">join 전</span>}</td>
              <td className="go">지도에서 보기 →</td>
            </tr>
          ))}
        </tbody>
      </table>}
      {st && <p className="muted small">수집 {st.started_at} ~ {st.finished_at}. 지도 배경·타일은 수집하지 않았습니다.</p>}
    </div>
  );
}

function Stat({ label, v, sub }: { label: string; v: number; sub?: string }) {
  return (
    <div className="stat">
      <div className="muted small">{label}</div>
      <div className="big">{v.toLocaleString()}</div>
      {sub && <div className="muted small">{sub}</div>}
    </div>
  );
}
