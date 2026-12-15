import type { CandidateTier, Scored } from "../types";

// 예비 현장 검토 순서. 자료 일치도와 기시공 결측값은 등급에 사용하지 않는다.
// 기존 물리·지역 가중치(0.40, 0.35)만 다시 정규화한다.
export function assignCandidateTiers(items: Scored[]): Scored[] {
  // 실제 데이터 번들에는 서버가 계산한 순위가 있다. 이 값을 우선 사용해 CSV·지도 순위를 일치시킨다.
  // 합성 데이터나 구버전 번들에는 아래 계산을 적용한다.
  const liveInput = items.filter((s) => !s.exclude_reason);
  if (liveInput.length && liveInput.every((s) =>
    (s.candidate_tier === 1 || s.candidate_tier === 2 || s.candidate_tier === 3) &&
    typeof s.candidate_rank === "number" && Number.isFinite(s.candidate_rank))) {
    return [...items].sort((a, b) => (a.candidate_rank ?? Infinity) - (b.candidate_rank ?? Infinity));
  }
  const output = items.map((s) => ({ ...s, candidate_tier: null as CandidateTier | null,
    candidate_rank: null as number | null, tier_score: null as number | null, tier_reason: "" }));
  const live = output.filter((s) => !s.exclude_reason);
  const flat = live.filter((s) => s.roof_type === "flat" && s.physical != null && s.region_need != null);
  flat.forEach((s) => { s.tier_score = (0.4 * s.physical! + 0.35 * s.region_need!) / 0.75; });
  flat.sort((a, b) => (b.tier_score ?? 0) - (a.tier_score ?? 0) || a.bld_id.localeCompare(b.bld_id));

  const third = Math.ceil(flat.length / 3);
  flat.forEach((s, i) => {
    s.candidate_tier = i < third ? 1 : i < 2 * third ? 2 : 3;
    s.tier_reason = `대장상 평지붕 추정 · 물리·지역 필요도 ${s.candidate_tier === 1 ? "상위" : s.candidate_tier === 2 ? "중간" : "하위"} 1/3`;
  });
  const review = live.filter((s) => s.candidate_tier === null)
    .sort((a, b) => (a.roof_type ?? "").localeCompare(b.roof_type ?? "") || a.bld_id.localeCompare(b.bld_id));
  review.forEach((s) => {
    s.candidate_tier = 3;
    s.tier_reason = s.roof_type === "flat" ? "물리·지역 필요도 자료 결측" : "대장상 평지붕 확인 안 됨 · 영상 재확인 필요";
  });
  [...flat, ...review].forEach((s, i) => { s.candidate_rank = i + 1; });
  return output.sort((a, b) => (a.candidate_rank ?? Infinity) - (b.candidate_rank ?? Infinity));
}
