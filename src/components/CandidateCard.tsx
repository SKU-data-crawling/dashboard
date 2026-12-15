import { useState } from "react";
import { COMPONENTS, COMPONENT_LABEL, type ReviewStatus, type Scored, type Weights } from "../types";
import { TIER_COLOR } from "./MapView";

const ROOF = { flat: "평지붕", pitched: "경사지붕", metal: "판넬·금속", unknown: "판단 불가", unreadable: "판독 불가" } as const;
const MATCH: Record<string, string> = {
  pk_wfs: "대장PK↔WFS 도형", pnu_unique: "PNU 단일 매칭", pnu_area_name: "PNU+면적·건물명", manual_review: "수동 검토 필요", none: "대장 없음",
};
const fmt = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? "–" : v.toFixed(d));
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${Math.round(v * 100)}%`);

export function CandidateCard({ s, weights, canSave, onSaveReview, onClose }: {
  s: Scored; weights: Weights; canSave: boolean;
  onSaveReview: (id: string, status: ReviewStatus, note: string) => Promise<void>; onClose: () => void;
}) {
  const [status, setStatus] = useState<ReviewStatus>(s.review_status ?? "unreviewed");
  const [note, setNote] = useState(s.review_note ?? "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const save = async () => {
    setSaving(true); setSaveError(""); setSaved(false);
    try { await onSaveReview(s.bld_id, status, note); setSaved(true); }
    catch (error) { setSaveError(error instanceof Error ? error.message : "저장에 실패했습니다"); }
    finally { setSaving(false); }
  };
  return (
    <aside className="card">
      <header className="card-head">
        <div>
          <div className="muted small">근거 카드</div>
          <h2>{s.bld_id} <span className="grade" style={{ background: TIER_COLOR[s.candidate_tier ?? 3] }}>{s.candidate_tier ?? "–"}순위 후보</span></h2>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="닫기">✕</button>
      </header>

      {s.exclude_reason ? (
        <div className="banner gray">1차 제외: {s.exclude_reason}</div>
      ) : (
        <div className="score-box">
          <div>
            <div className="muted small">검토 순서</div>
            <div className="big">#{s.candidate_rank ?? "–"}</div>
          </div>
          <div>
            <div className="muted small">후보 지표</div>
            <div className="big">{fmt(s.tier_score)}</div>
          </div>
          <div>
            <div className="muted small">참고 종합점수</div>
            <div className="big">{s.score !== null ? fmt(s.score) : `${fmt(s.score_low, 0)}~${fmt(s.score_high, 0)}`}</div>
          </div>
        </div>
      )}
      {!s.exclude_reason && <p className="tier-explain">{s.tier_reason} · 자료 일치도는 순위에 사용하지 않음</p>}

      <section className="review-panel">
        <h3>관리자 검토 기록</h3>
        {!canSave && <p className="muted small">FastAPI 서버에 연결하면 검토 기록을 저장할 수 있습니다.</p>}
        <label htmlFor="review-status">검토 상태</label>
        <select id="review-status" value={status} onChange={(e) => { setStatus(e.target.value as ReviewStatus); setSaved(false); }}>
          <option value="unreviewed">미검토</option>
          <option value="needs_visit">현장 확인 필요</option>
          <option value="candidate">후보 유지</option>
          <option value="excluded">검토 대상 제외</option>
        </select>
        <label htmlFor="review-note">검토 메모</label>
        <textarea id="review-note" maxLength={2000} rows={3} value={note}
          onChange={(e) => { setNote(e.target.value); setSaved(false); }} placeholder="확인한 내용과 다음 조치를 기록하세요" />
        <div className="review-actions"><button type="button" onClick={save} disabled={saving || !canSave}>{saving ? "저장 중…" : "검토 기록 저장"}</button>
          {saved && <span className="save-ok">저장됨</span>}{saveError && <span className="save-error">{saveError}</span>}</div>
        {s.review_updated_at && <p className="muted small">마지막 저장: {s.review_updated_at.replace("T", " ")}</p>}
      </section>

      <section>
        <h3>참고 점수 구성 <span className="muted small">· 후보 1·2·3순위와 별도</span></h3>
        {COMPONENTS.map((c) => {
          const v = s[c];
          return (
            <div key={c} className="bar-row">
              <span className="bar-label">{COMPONENT_LABEL[c]} <span className="muted small">×{weights[c].toFixed(2)}</span></span>
              <div className="bar">
                {v === null ? <div className="bar-missing">결측 (0~100 범위로 반영)</div>
                  : <div className="bar-fill" style={{ width: `${v}%` }} />}
              </div>
              <span className="bar-val">{fmt(v, 0)}</span>
            </div>
          );
        })}
      </section>

      <section>
        <h3>{s.roof_source === "register" ? "지붕 정보 추정" : "옥상 판독"} {s.roof_source === "register" && <span className="muted small">· 건축물대장 기재값 기반, 영상 미사용</span>}</h3>
        <dl>
          {s.roof_basis && (<><dt>근거</dt><dd>{s.roof_basis}</dd></>)}
          <dt>형태 추정</dt><dd>{s.roof_type ? ROOF[s.roof_type] : "–"} {s.flat_prob != null && <span className="muted">({s.roof_source === "register" ? "규칙 확신도" : "평지붕 확률"} {pct(s.flat_prob)})</span>}</dd>
          {s.unreadable_reason && (<><dt>판독 불가 사유</dt><dd>{s.unreadable_reason}</dd></>)}
          <dt>{s.roof_source === "register" ? "건물 도형·대장 면적" : "가시 평지붕 면적"}</dt>
          <dd>{s.area_m2 != null ? `${fmt(s.area_low_m2, 0)} ~ ${fmt(s.area_high_m2, 0)}㎡ (도형 ${fmt(s.area_m2, 0)}㎡)` : "–"}</dd>
          <dt>장애물 비율</dt><dd>{pct(s.obstacle_ratio)}</dd>
          <dt>녹색 / 흰색 표면</dt><dd>{pct(s.green_ratio)} / {pct(s.white_ratio)} <span className="muted small">관찰값 · 방수·기시공 판정 아님</span></dd>
          <dt>영상 촬영일</dt><dd>{s.image_date ?? "–"}</dd>
        </dl>
      </section>

      <section>
        <h3>결합·자료</h3>
        <dl>
          <dt>대장 용도</dt><dd>{s.mainPurpsCdNm ?? "–"}</dd>
          <dt>자료 일치도</dt><dd>{s.confidence} · 건물 도형과 대장 면적 비교</dd>
          <dt>결합 방법</dt><dd>{MATCH[s.match_method ?? ""] ?? s.match_method ?? "–"} <span className="muted">(score {fmt(s.match_score, 2)})</span></dd>
          {s.missing_reason && (<><dt>결합 메모</dt><dd>{s.missing_reason}</dd></>)}
          <dt>지역 통계</dt><dd>{s.adm_nm ?? "–"} · {s.stat_year ?? "–"}년 · 행정동 단위</dd>
          {s.senior_population != null && (<><dt>65세 이상 / 고령 1인가구</dt>
            <dd>{s.senior_population.toLocaleString()}명 / {s.senior_single_households?.toLocaleString() ?? "–"}가구
              <span className="muted small"> (㎢당 {fmt(s.senior_population_per_km2, 0)}명 · {fmt(s.senior_single_households_per_km2, 0)}가구)</span></dd></>)}
          {s.useAprDay && (<><dt>사용승인일</dt><dd>{s.useAprDay}</dd></>)}
          {s.missing.length > 0 && (<><dt>결측 항목</dt><dd>{s.missing.map((m) => COMPONENT_LABEL[m]).join(", ")}</dd></>)}
          {s.platPlc && (<><dt>주소(내부용)</dt><dd>{s.platPlc}</dd></>)}
        </dl>
      </section>

      <p className="foot muted small">
        현장 조사 순서를 돕는 참고 자료입니다. 지원 자격·시공 가능 여부·면적은 공고 기준과 현장 실측으로 확인하세요.
      </p>
    </aside>
  );
}
