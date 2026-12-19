import { fmt } from "./format";
import { tCritical } from "./distributions";

export function mean(values: number[]) {
  if (!values.length) return NaN;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function variance(values: number[], sample = true) {
  if (values.length < (sample ? 2 : 1)) return NaN;
  const m = mean(values);
  const ss = values.reduce((sum, value) => sum + (value - m) ** 2, 0);
  return ss / (values.length - (sample ? 1 : 0));
}

export function sd(values: number[], sample = true) {
  const v = variance(values, sample);
  return Number.isFinite(v) ? Math.sqrt(v) : NaN;
}

export function median(values: number[]) {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function ranks(values: number[]) {
  const indexed = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const out = Array(values.length).fill(0);
  for (let i = 0; i < indexed.length; ) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].value === indexed[i].value) j++;
    const rank = (i + j + 2) / 2;
    for (let k = i; k <= j; k++) out[indexed[k].index] = rank;
    i = j + 1;
  }
  return out;
}

export interface MeanSummary { n: number; mean: number; sd: number; se: number; ciLow: number; ciHigh: number }

export function summarize(values: number[]): MeanSummary {
  const n = values.length;
  const m = mean(values);
  const s = sd(values);
  const se = n ? s / Math.sqrt(n) : NaN;
  const crit = n > 1 ? tCritical(n - 1) : NaN;
  return { n, mean: m, sd: s, se, ciLow: m - crit * se, ciHigh: m + crit * se };
}

export function histogram(values: number[], bins = 6) {
  if (!values.length) return { labels: [] as string[], counts: [] as number[] };
  const min = Math.min(...values), max = Math.max(...values);
  if (min === max) return { labels: [fmt(min)], counts: [values.length] };
  const width = (max - min) / bins;
  const counts = Array(bins).fill(0);
  for (const value of values) {
    const index = Math.min(bins - 1, Math.floor((value - min) / width));
    counts[index] += 1;
  }
  const labels = counts.map((_, i) => `${fmt(min + i * width, 1)}–${fmt(min + (i + 1) * width, 1)}`);
  return { labels, counts };
}

export function bonferroniAlpha(tests: number, alpha = 0.05) {
  return tests > 1 ? alpha / tests : alpha;
}
