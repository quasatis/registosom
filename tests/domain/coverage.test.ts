import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { coverageInPeriod, mergeIntervals, mergeWindowIntoIntervals } from "../../services/domain/src/coverage.ts";

describe("cobertura temporal", () => {
  it("une janelas sobrepostas em vez de somar as durações", () => {
    const merged = mergeIntervals([
      { startedAt: 0, endedAt: 10_000 },
      { startedAt: 2_000, endedAt: 12_000 },
      { startedAt: 4_000, endedAt: 14_000 },
    ]);
    assert.deepEqual(merged, [{ startedAt: 0, endedAt: 14_000 }]);
    const coverage = coverageInPeriod(merged, 0, 20_000);
    assert.equal(coverage.capturedMs, 14_000);
    assert.equal(coverage.uncoveredMs, 6_000);
  });

  it("mantém um intervalo separado quando há um intervalo sem janelas", () => {
    const merged = mergeWindowIntoIntervals(
      [{ startedAt: 0, endedAt: 10_000 }],
      { startedAt: 20_000, endedAt: 30_000 },
    );
    assert.deepEqual(merged, [
      { startedAt: 0, endedAt: 10_000 },
      { startedAt: 20_000, endedAt: 30_000 },
    ]);
    const coverage = coverageInPeriod(merged, 0, 30_000);
    assert.equal(coverage.capturedMs, 20_000);
    assert.equal(coverage.uncoveredMs, 10_000);
  });

  it("recorta a cobertura ao período do relatório", () => {
    const coverage = coverageInPeriod(
      [{ startedAt: 0, endedAt: 20_000 }],
      5_000,
      15_000,
    );
    assert.equal(coverage.periodMs, 10_000);
    assert.equal(coverage.capturedMs, 10_000);
    assert.equal(coverage.uncoveredMs, 0);
    assert.equal(coverage.ratio, 1);
  });
});
