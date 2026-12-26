export type Interval = {
  startedAt: number;
  endedAt: number;
};

export type CoverageTotals = {
  periodMs: number;
  capturedMs: number;
  uncoveredMs: number;
  ratio: number;
};

export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((item) => item.endedAt > item.startedAt)
    .map((item) => ({ startedAt: item.startedAt, endedAt: item.endedAt }))
    .sort((left, right) => left.startedAt - right.startedAt || left.endedAt - right.endedAt);
  const merged: Interval[] = [];
  for (const item of sorted) {
    const last = merged[merged.length - 1];
    if (!last || item.startedAt > last.endedAt) {
      merged.push(item);
      continue;
    }
    last.endedAt = Math.max(last.endedAt, item.endedAt);
  }
  return merged;
}

export function clipInterval(interval: Interval, from: number, to: number): Interval | null {
  const startedAt = Math.max(interval.startedAt, from);
  const endedAt = Math.min(interval.endedAt, to);
  if (endedAt <= startedAt) return null;
  return { startedAt, endedAt };
}

export function durationMs(intervals: Interval[]): number {
  return intervals.reduce((sum, item) => sum + (item.endedAt - item.startedAt), 0);
}

export function coverageInPeriod(intervals: Interval[], from: number, to: number): CoverageTotals {
  const periodMs = Math.max(0, to - from);
  const capturedMs = durationMs(
    mergeIntervals(intervals)
      .map((item) => clipInterval(item, from, to))
      .filter((item): item is Interval => item !== null),
  );
  return {
    periodMs,
    capturedMs,
    uncoveredMs: Math.max(0, periodMs - capturedMs),
    ratio: periodMs === 0 ? 0 : capturedMs / periodMs,
  };
}

export function mergeWindowIntoIntervals(existing: Interval[], window: Interval): Interval[] {
  return mergeIntervals([...existing, window]);
}
