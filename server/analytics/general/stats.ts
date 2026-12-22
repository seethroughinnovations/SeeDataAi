import { chiSquareP, fP, logGamma, normalTwoTail, studentTTwoTail, tCritical } from "@/server/analytics/stats/distributions";
import { mean, median, ranks, sd, variance } from "@/server/analytics/stats/descriptive";

export const ALPHA = 0.05;
export const CAUTION_SIZE = 30;
export const PRIVACY_SIZE = 10;
export const Z95 = 1.959963984540054;

export function tieSum(values: number[]) {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  let ties = 0;
  for (const count of counts.values()) if (count > 1) ties += count ** 3 - count;
  return ties;
}

/** Wilson score interval for a proportion, returned on the 0 to 1 scale. */
export function wilson(successes: number, n: number, z = Z95) {
  if (n <= 0) return { low: NaN, high: NaN };
  const p = successes / n;
  const z2 = z * z;
  const denominator = 1 + z2 / n;
  const centre = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return { low: Math.max(0, (centre - margin) / denominator), high: Math.min(1, (centre + margin) / denominator) };
}

/** Inclusive quartile, matching the spreadsheet QUARTILE.INC method. */
export function quartileInclusive(values: number[], q: number) {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const fraction = position - lower;
  if (lower + 1 >= sorted.length) return sorted[lower];
  return sorted[lower] + fraction * (sorted[lower + 1] - sorted[lower]);
}

export function skewness(values: number[]) {
  const n = values.length;
  if (n < 3) return NaN;
  const m = mean(values);
  const s = sd(values);
  if (!s) return 0;
  const sum = values.reduce((total, value) => total + ((value - m) / s) ** 3, 0);
  return (n / ((n - 1) * (n - 2))) * sum;
}

export function excessKurtosis(values: number[]) {
  const n = values.length;
  if (n < 4) return NaN;
  const m = mean(values);
  const s = sd(values);
  if (!s) return 0;
  const sum = values.reduce((total, value) => total + ((value - m) / s) ** 4, 0);
  return ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * sum - (3 * (n - 1) ** 2) / ((n - 2) * (n - 3));
}

export function meanInterval(values: number[]) {
  const n = values.length;
  const m = mean(values);
  const s = sd(values);
  if (n < 2 || !Number.isFinite(s)) return { low: NaN, high: NaN };
  const margin = tCritical(n - 1, ALPHA) * s / Math.sqrt(n);
  return { low: m - margin, high: m + margin };
}

export function shapeIsSkewed(values: number[]) {
  const skew = skewness(values);
  const kurtosis = excessKurtosis(values);
  return (Number.isFinite(skew) && Math.abs(skew) > 1) || (Number.isFinite(kurtosis) && Math.abs(kurtosis) > 2);
}

export function histogramBins(values: number[], bins = 10) {
  if (!values.length) return { labels: [] as string[], counts: [] as number[] };
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return { labels: [formatNumber(min, 1)], counts: [values.length] };
  const width = (max - min) / bins;
  const counts = Array<number>(bins).fill(0);
  for (const value of values) counts[Math.min(bins - 1, Math.max(0, Math.floor((value - min) / width)))] += 1;
  const labels = counts.map((_, i) => `${formatNumber(min + i * width, 1)}–${formatNumber(min + (i + 1) * width, 1)}`);
  return { labels, counts };
}

export function formatNumber(value: number, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export function formatPercent(value: number) {
  if (!Number.isFinite(value)) return "—";
  return `${value.toFixed(1)}%`;
}

export function formatP(p: number) {
  if (!Number.isFinite(p)) return "—";
  if (p < 0.001) return "< 0.001";
  return `= ${p.toFixed(3)}`;
}

export function dLabel(d: number) {
  const abs = Math.abs(d);
  if (!Number.isFinite(abs)) return "not estimated";
  if (abs < 0.2) return "very small";
  if (abs < 0.5) return "small";
  if (abs < 0.8) return "medium";
  return "large";
}

export function rankEffectLabel(r: number) {
  const abs = Math.abs(r);
  if (!Number.isFinite(abs)) return "not estimated";
  if (abs < 0.1) return "negligible";
  if (abs < 0.3) return "small";
  if (abs < 0.5) return "medium";
  return "large";
}

export function anovaEffectLabel(value: number) {
  if (!Number.isFinite(value)) return "not estimated";
  if (value < 0.06) return "small";
  if (value < 0.14) return "medium";
  return "large";
}

export function cramerLabel(v: number) {
  if (!Number.isFinite(v)) return "not estimated";
  if (v < 0.1) return "negligible";
  if (v < 0.3) return "weak";
  if (v < 0.5) return "moderate";
  return "strong";
}

export function alphaReading(alpha: number) {
  if (!Number.isFinite(alpha)) return "not estimated";
  if (alpha >= 0.9) return "excellent";
  if (alpha >= 0.8) return "good";
  if (alpha >= 0.7) return "acceptable";
  if (alpha >= 0.6) return "questionable";
  return "poor";
}

export function welchT(a: number[], b: number[]) {
  if (a.length < 2 || b.length < 2) return null;
  const n1 = a.length, n2 = b.length;
  const m1 = mean(a), m2 = mean(b);
  const v1 = variance(a), v2 = variance(b);
  const se = Math.sqrt(v1 / n1 + v2 / n2);
  const t = se ? (m1 - m2) / se : NaN;
  const dfExact = (v1 / n1 + v2 / n2) ** 2 / ((v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1));
  const df = Math.floor(dfExact);
  const pooled = Math.sqrt(((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2));
  const d = pooled ? (m1 - m2) / pooled : NaN;
  const crit = df > 0 ? tCritical(df, ALPHA) : NaN;
  return {
    t,
    df,
    p: df > 0 ? studentTTwoTail(t, df) : NaN,
    d,
    diff: m1 - m2,
    ciLow: m1 - m2 - crit * se,
    ciHigh: m1 - m2 + crit * se,
  };
}

export function mannWhitneyTemplate(a: number[], b: number[]) {
  if (!a.length || !b.length) return null;
  const combined = [...a, ...b];
  const ranked = ranks(combined);
  const n1 = a.length, n2 = b.length, n = n1 + n2;
  const r1 = ranked.slice(0, n1).reduce((sum, value) => sum + value, 0);
  const u1 = r1 - (n1 * (n1 + 1)) / 2;
  const u2 = n1 * n2 - u1;
  const u = Math.min(u1, u2);
  const ties = tieSum(combined);
  const sigma = n > 1 ? Math.sqrt(((n1 * n2) / 12) * ((n + 1) - ties / (n * (n - 1)))) : NaN;
  const z = sigma ? (u - (n1 * n2) / 2) / sigma : 0;
  return {
    u,
    u1,
    z,
    p: normalTwoTail(z),
    r: Math.abs(z) / Math.sqrt(n),
    median1: median(a),
    median2: median(b),
    chance: (u1 / (n1 * n2)),
  };
}

export function anovaTemplate(groups: { name: string; values: number[] }[]) {
  const usable = groups.filter(group => group.values.length >= 1);
  if (usable.length < 2) return null;
  const all = usable.flatMap(group => group.values);
  const n = all.length;
  const k = usable.length;
  if (n <= k) return null;
  const grand = mean(all);
  let ssb = 0;
  let ssw = 0;
  for (const group of usable) {
    const m = mean(group.values);
    ssb += group.values.length * (m - grand) ** 2;
    ssw += group.values.reduce((sum, value) => sum + (value - m) ** 2, 0);
  }
  const df1 = k - 1;
  const df2 = n - k;
  const f = ssw > 0 ? (ssb / df1) / (ssw / df2) : NaN;
  return { f, df1, df2, p: fP(f, df1, df2), eta2: ssb + ssw ? ssb / (ssb + ssw) : NaN };
}

export function kruskalTemplate(groups: { name: string; values: number[] }[]) {
  const usable = groups.filter(group => group.values.length >= 1);
  if (usable.length < 2) return null;
  const labels: number[] = [];
  const values: number[] = [];
  usable.forEach((group, index) => group.values.forEach(value => { labels.push(index); values.push(value); }));
  const n = values.length;
  if (n <= usable.length) return null;
  const ranked = ranks(values);
  const sums = usable.map(() => 0);
  ranked.forEach((rank, i) => { sums[labels[i]] += rank; });
  let h = (12 / (n * (n + 1))) * sums.reduce((sum, rankSum, i) => sum + rankSum ** 2 / usable[i].values.length, 0) - 3 * (n + 1);
  const denominator = 1 - tieSum(values) / (n ** 3 - n);
  if (denominator > 0) h /= denominator;
  const df = usable.length - 1;
  return { h, df, p: chiSquareP(h, df), epsilon2: h / (n - 1) };
}

export function chiSquareTemplate(table: number[][]) {
  const rows = table.length;
  const cols = table[0]?.length || 0;
  if (rows < 2 || cols < 2) return null;
  const rowSums = table.map(row => row.reduce((sum, value) => sum + value, 0));
  const colSums = Array.from({ length: cols }, (_, j) => table.reduce((sum, row) => sum + row[j], 0));
  const n = rowSums.reduce((sum, value) => sum + value, 0);
  if (!n) return null;
  let chi = 0;
  let minExpected = Infinity;
  const expected: number[][] = [];
  for (let i = 0; i < rows; i++) {
    expected.push([]);
    for (let j = 0; j < cols; j++) {
      const value = (rowSums[i] * colSums[j]) / n;
      expected[i].push(value);
      minExpected = Math.min(minExpected, value);
      if (value > 0) chi += (table[i][j] - value) ** 2 / value;
    }
  }
  const df = (rows - 1) * (cols - 1);
  const divisor = n * Math.min(rows - 1, cols - 1);
  return { chi, df, p: chiSquareP(chi, df), v: divisor ? Math.sqrt(chi / divisor) : NaN, n, minExpected, rowSums, colSums, expected };
}

function logChoose(n: number, k: number) {
  if (k < 0 || k > n) return -Infinity;
  return logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
}

export function fisher2x2(table: number[][]) {
  if (table.length !== 2 || table.some(row => row.length !== 2)) return null;
  const [[a, b], [c, d]] = table;
  const row1 = a + b;
  const col1 = a + c;
  const n = row1 + c + d;
  if (!n) return null;
  const probability = (x: number) => Math.exp(logChoose(col1, x) + logChoose(n - col1, row1 - x) - logChoose(n, row1));
  const observed = probability(a);
  let p = 0;
  for (let x = Math.max(0, row1 - (n - col1)); x <= Math.min(row1, col1); x++) {
    const px = probability(x);
    if (px <= observed * (1 + 1e-7)) p += px;
  }
  const oddsRatio = b * c ? (a * d) / (b * c) : a * d === 0 ? NaN : Infinity;
  return { p: Math.min(1, p), oddsRatio };
}

function logTableProbability(table: number[][]) {
  const rowSums = table.map(row => row.reduce((sum, value) => sum + value, 0));
  const cols = table[0].length;
  const colSums = Array.from({ length: cols }, (_, j) => table.reduce((sum, row) => sum + row[j], 0));
  const n = rowSums.reduce((sum, value) => sum + value, 0);
  let value = -logGamma(n + 1);
  for (const sum of rowSums) value += logGamma(sum + 1);
  for (const sum of colSums) value += logGamma(sum + 1);
  for (const row of table) for (const cell of row) value -= logGamma(cell + 1);
  return value;
}

/** Monte Carlo Fisher-Freeman-Halton test for tables larger than 2 x 2, with fixed margins. */
export function fisherMonteCarlo(table: number[][], iterations = 20000) {
  const rowSums = table.map(row => row.reduce((sum, value) => sum + value, 0));
  const cols = table[0]?.length || 0;
  const colSums = Array.from({ length: cols }, (_, j) => table.reduce((sum, row) => sum + row[j], 0));
  if (table.length < 2 || cols < 2) return null;
  const pool: number[] = [];
  colSums.forEach((count, column) => { for (let i = 0; i < count; i++) pool.push(column); });
  const observed = logTableProbability(table);
  let seed = 123456789;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let extreme = 0;
  for (let iteration = 0; iteration < iterations; iteration++) {
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const sample = rowSums.map(() => Array<number>(cols).fill(0));
    let cursor = 0;
    rowSums.forEach((count, row) => {
      for (let i = 0; i < count; i++) sample[row][shuffled[cursor++]] += 1;
    });
    if (logTableProbability(sample) <= observed + 1e-9) extreme += 1;
  }
  return { p: (extreme + 1) / (iterations + 1), iterations };
}

export function pairedTemplate(before: number[], after: number[]) {
  const n = before.length;
  if (n < 2 || after.length !== n) return null;
  const diff = after.map((value, i) => value - before[i]);
  const change = mean(diff);
  const s = sd(diff);
  const se = s / Math.sqrt(n);
  const t = se ? change / se : s === 0 && change === 0 ? 0 : NaN;
  const df = n - 1;
  const crit = tCritical(df, ALPHA);
  const beforeMean = mean(before);
  return {
    n,
    beforeMean,
    beforeSd: sd(before),
    afterMean: mean(after),
    afterSd: sd(after),
    change,
    percentChange: beforeMean ? (change / beforeMean) * 100 : NaN,
    t,
    df,
    p: Number.isFinite(t) ? studentTTwoTail(t, df) : NaN,
    d: s ? change / s : NaN,
    ciLow: change - crit * se,
    ciHigh: change + crit * se,
    diff,
  };
}

export function wilcoxonTemplate(before: number[], after: number[]) {
  if (before.length !== after.length) return null;
  const diff = after.map((value, i) => value - before[i]);
  const nonzero = diff.filter(value => value !== 0);
  const n = nonzero.length;
  const increased = nonzero.filter(value => value > 0).length;
  const decreased = nonzero.filter(value => value < 0).length;
  if (!n) return { n: 0, increased, decreased, wPlus: 0, wMinus: 0, z: NaN, p: NaN, r: NaN, medianChange: median(diff) };
  const absolute = nonzero.map(Math.abs);
  const ranked = ranks(absolute);
  let wPlus = 0;
  nonzero.forEach((value, i) => { if (value > 0) wPlus += ranked[i]; });
  const wMinus = (n * (n + 1)) / 2 - wPlus;
  const sigma = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - tieSum(absolute) / 48);
  const z = sigma ? (wPlus - (n * (n + 1)) / 4) / sigma : 0;
  return { n, increased, decreased, wPlus, wMinus, z, p: normalTwoTail(z), r: Math.abs(z) / Math.sqrt(n), medianChange: median(diff) };
}

function binomialCdf(k: number, n: number, p: number) {
  let total = 0;
  for (let i = 0; i <= k; i++) total += Math.exp(logChoose(n, i) + i * Math.log(p) + (n - i) * Math.log(1 - p));
  return total;
}

export function signTest(increased: number, decreased: number) {
  const n = increased + decreased;
  if (!n) return 1;
  return Math.min(1, 2 * binomialCdf(Math.min(increased, decreased), n, 0.5));
}

export function pearsonTemplate(x: number[], y: number[]) {
  const n = x.length;
  if (n !== y.length || n < 3) return null;
  const mx = mean(x), my = mean(y);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (x[i] - mx) * (y[i] - my);
    dx += (x[i] - mx) ** 2;
    dy += (y[i] - my) ** 2;
  }
  const r = dx && dy ? num / Math.sqrt(dx * dy) : NaN;
  const df = n - 2;
  const t = Number.isFinite(r) && Math.abs(r) < 1 ? r * Math.sqrt(df / (1 - r * r)) : Math.abs(r) === 1 ? Infinity : NaN;
  const p = Math.abs(r) === 1 ? 0 : studentTTwoTail(t, df);
  return { n, r, p, df };
}

export function spearmanTemplate(x: number[], y: number[]) {
  if (x.length !== y.length || x.length < 3) return null;
  const result = pearsonTemplate(ranks(x), ranks(y));
  return result ? { ...result, rho: result.r } : null;
}

export function cronbachTemplate(items: number[][]) {
  const k = items.length;
  const n = items[0]?.length || 0;
  if (k < 2 || n < 3 || items.some(item => item.length !== n)) return null;
  const itemVars = items.map(item => variance(item));
  const totals = Array.from({ length: n }, (_, i) => items.reduce((sum, item) => sum + item[i], 0));
  const totalVar = variance(totals);
  if (!totalVar) return { alpha: NaN, k, n };
  return { alpha: (k / (k - 1)) * (1 - itemVars.reduce((sum, value) => sum + value, 0) / totalVar), k, n };
}
