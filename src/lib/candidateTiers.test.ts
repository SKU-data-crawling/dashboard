import { describe, expect, it } from "vitest";
import { assignCandidateTiers } from "./candidateTiers";
import { rankAll } from "./scoring";
import type { BuildingProps, Grade } from "../types";

const weights = { physical: 0.4, region_need: 0.35, non_support: 0.15, reliability: 0.1 };
const building = (id: string, physical: number, roof_type: BuildingProps["roof_type"], confidence: Grade): BuildingProps => ({
  bld_id: id, physical, roof_type, region_need: 60, non_support: null,
  reliability: { A: 100, B: 60, C: 20 }[confidence], confidence,
});

describe("candidate tiers", () => {
  it("splits flat-roof candidates into thirds and sends other roofs to review", () => {
    const input = [90, 80, 70, 60, 50, 40].map((v, i) => building(`B${i}`, v, "flat", "A"));
    input.push(building("B6", 99, "pitched", "A"));
    const tiers = assignCandidateTiers(rankAll(input, weights));
    expect(tiers.map((s) => s.candidate_tier)).toEqual([1, 1, 2, 2, 3, 3, 3]);
    expect(tiers.map((s) => s.candidate_rank)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("does not use the A/B/C data-match grade to assign a tier", () => {
    const input = [90, 80, 70].map((v, i) => building(`B${i}`, v, "flat", "A"));
    const changed = input.map((b, i) => ({ ...b, confidence: "C" as Grade, reliability: 20 + i }));
    const before = assignCandidateTiers(rankAll(input, weights));
    const after = assignCandidateTiers(rankAll(changed, weights));
    expect(after.map((s) => [s.bld_id, s.candidate_tier])).toEqual(before.map((s) => [s.bld_id, s.candidate_tier]));
  });
});
