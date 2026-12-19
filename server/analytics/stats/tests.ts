import { mean, median, ranks, sd, variance } from "./descriptive";
import { chiSquareP, fP, logGamma, normalTwoTail, studentTTwoTail, tCritical } from "./distributions";
import { interpretD } from "./format";

function tieCorrection(values: number[]) {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  let ties = 0;
  for (const count of counts.values()) if (count > 1) ties += count ** 3 - count;
  return ties;
}

export function cohensDIndependent(a: number[], b: number[]) {
  const n1 = a.length, n2 = b.length;
  const sp = Math.sqrt(((n1 - 1) * variance(a) + (n2 - 1) * variance(b)) / (n1 + n2 - 2));
  return sp ? (mean(a) - mean(b)) / sp : NaN;
}

export function cohensDPaired(diff: number[]) {
  const s = sd(diff);
  return s ? mean(diff) / s : NaN;
}

export interface TTestResult {
  test: string;
  n1: number;
  n2: number;
  mean1: number;
  mean2: number;
  sd1: number;
  sd2: number;
  diff: number;
  ciLow: number;
  ciHigh: number;
  statistic: number;
  df: number;
  p: number;
  d: number;
}

export function independentTTest(a: number[], b: number[], welch: boolean): TTestResult | null {
  if (a.length < 2 || b.length < 2) return null;
  const m1 = mean(a), m2 = mean(b), v1 = variance(a), v2 = variance(b);
  const n1 = a.length, n2 = b.length;
  let statistic: number, df: number, se: number;
  if (welch) {
    se = Math.sqrt(v1 / n1 + v2 / n2);
    statistic = se ? (m1 - m2) / se : NaN;
    df = (v1 / n1 + v2 / n2) ** 2 / ((v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1));
  } else {
    const sp2 = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2);
    se = Math.sqrt(sp2 * (1 / n1 + 1 / n2));
    statistic = se ? (m1 - m2) / se : NaN;
    df = n1 + n2 - 2;
  }
  const crit = tCritical(df);
  return {
    test: welch ? "Welch t-test" : "Independent t-test",
    n1, n2, mean1: m1, mean2: m2, sd1: Math.sqrt(v1), sd2: Math.sqrt(v2),
    diff: m1 - m2, ciLow: m1 - m2 - crit * se, ciHigh: m1 - m2 + crit * se,
    statistic, df, p: studentTTwoTail(statistic, df), d: cohensDIndependent(a, b),
  };
}

export function pairedTTest(pre: number[], post: number[]): TTestResult | null {
  if (pre.length !== post.length || pre.length < 3) return null;
  const diff = post.map((value, i) => value - pre[i]);
  const n = diff.length;
  const m = mean(diff);
  const s = sd(diff);
  const se = s / Math.sqrt(n);
  const statistic = se ? m / se : NaN;
  const df = n - 1;
  const crit = tCritical(df);
  return {
    test: "Paired t-test",
    n1: n, n2: n, mean1: mean(pre), mean2: mean(post), sd1: sd(pre), sd2: sd(post),
    diff: m, ciLow: m - crit * se, ciHigh: m + crit * se,
    statistic, df, p: studentTTwoTail(statistic, df), d: cohensDPaired(diff),
  };
}

export interface RankTestResult { test: string; statistic: number; z: number; p: number; r: number; n1: number; n2: number }

export function mannWhitney(a: number[], b: number[]): RankTestResult | null {
  if (a.length < 2 || b.length < 2) return null;
  const combined = [...a, ...b];
  const ranked = ranks(combined);
  const rankA = ranked.slice(0, a.length).reduce((sum, value) => sum + value, 0);
  const n1 = a.length, n2 = b.length;
  const u = rankA - n1 * (n1 + 1) / 2;
  const mu = n1 * n2 / 2;
  const ties = tieCorrection(combined);
  const n = n1 + n2;
  const sigma = Math.sqrt(n1 * n2 / 12 * ((n + 1) - ties / (n * (n - 1))));
  const z = sigma ? (u - mu - Math.sign(u - mu) * 0.5) / sigma : 0;
  const r = 1 - 2 * u / (n1 * n2); // rank-biserial, sign follows group A vs B
  return { test: "Mann-Whitney U", statistic: u, z, p: normalTwoTail(z), r, n1, n2 };
}

export function wilcoxonSignedRank(pre: number[], post: number[]): RankTestResult | null {
  if (pre.length !== post.length) return null;
  const diffs = post.map((value, i) => value - pre[i]).filter(value => value !== 0);
  const n = diffs.length;
  if (n < 3) return null;
  const abs = diffs.map(Math.abs);
  const ranked = ranks(abs);
  let wPlus = 0;
  diffs.forEach((diff, i) => { if (diff > 0) wPlus += ranked[i]; });
  const wMinus = n * (n + 1) / 2 - wPlus;
  const w = Math.min(wPlus, wMinus);
  const mu = n * (n + 1) / 4;
  const ties = tieCorrection(abs);
  const sigma = Math.sqrt(n * (n + 1) * (2 * n + 1) / 24 - ties / 48);
  const z = sigma ? (wPlus - mu - Math.sign(wPlus - mu) * 0.5) / sigma : 0;
  const r = (wPlus - wMinus) / (n * (n + 1) / 2);
  return { test: "Wilcoxon signed-rank", statistic: w, z, p: normalTwoTail(z), r, n1: n, n2: n };
}

export interface AnovaResult {
  test: string;
  f: number;
  df1: number;
  df2: number;
  p: number;
  eta2: number;
  groups: { name: string; n: number; mean: number; sd: number }[];
}

export function oneWayAnova(groups: { name: string; values: number[] }[]): AnovaResult | null {
  const usable = groups.filter(group => group.values.length >= 2);
  if (usable.length < 3) return null;
  const all = usable.flatMap(group => group.values);
  const grand = mean(all);
  const n = all.length;
  const k = usable.length;
  let ssb = 0, ssw = 0;
  for (const group of usable) {
    const m = mean(group.values);
    ssb += group.values.length * (m - grand) ** 2;
    ssw += group.values.reduce((sum, value) => sum + (value - m) ** 2, 0);
  }
  const df1 = k - 1, df2 = n - k;
  const f = df2 > 0 && ssw > 0 ? (ssb / df1) / (ssw / df2) : NaN;
  return {
    test: "One-way ANOVA",
    f, df1, df2, p: fP(f, df1, df2), eta2: ssb + ssw ? ssb / (ssb + ssw) : NaN,
    groups: usable.map(group => ({ name: group.name, n: group.values.length, mean: mean(group.values), sd: sd(group.values) })),
  };
}

export function kruskalWallis(groups: { name: string; values: number[] }[]) {
  const usable = groups.filter(group => group.values.length >= 2);
  if (usable.length < 3) return null;
  const labels: number[] = [];
  const values: number[] = [];
  usable.forEach((group, index) => group.values.forEach(value => { labels.push(index); values.push(value); }));
  const ranked = ranks(values);
  const n = values.length;
  const rankSums = usable.map(() => 0);
  const ns = usable.map(group => group.values.length);
  ranked.forEach((rank, i) => { rankSums[labels[i]] += rank; });
  let h = 12 / (n * (n + 1)) * rankSums.reduce((sum, rankSum, i) => sum + rankSum ** 2 / ns[i], 0) - 3 * (n + 1);
  const ties = tieCorrection(values);
  const denom = 1 - ties / (n ** 3 - n);
  if (denom > 0) h /= denom;
  const df = usable.length - 1;
  const eta2 = n > usable.length ? Math.max(0, (h - usable.length + 1) / (n - usable.length)) : NaN;
  return {
    test: "Kruskal-Wallis",
    f: h, df1: df, df2: n - usable.length, p: chiSquareP(h, df), eta2,
    groups: usable.map(group => ({ name: group.name, n: group.values.length, mean: mean(group.values), sd: sd(group.values) })),
  };
}

export function pearson(x: number[], y: number[]) {
  if (x.length !== y.length || x.length < 3) return null;
  const mx = mean(x), my = mean(y);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < x.length; i++) {
    const a = x[i] - mx, b = y[i] - my;
    num += a * b; dx += a * a; dy += b * b;
  }
  const r = dx && dy ? num / Math.sqrt(dx * dy) : NaN;
  const df = x.length - 2;
  const t = Number.isFinite(r) && Math.abs(r) < 1 ? r * Math.sqrt(df / (1 - r * r)) : NaN;
  return { test: "Pearson correlation", n: x.length, r, t, df, p: studentTTwoTail(t, df) };
}

export function spearman(x: number[], y: number[]) {
  if (x.length !== y.length || x.length < 3) return null;
  const result = pearson(ranks(x), ranks(y));
  return result ? { ...result, test: "Spearman correlation" } : null;
}

function logChoose(n: number, k: number) {
  if (k < 0 || k > n) return -Infinity;
  return logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
}

function hypergeometricP(a: number, row1: number, col1: number, n: number) {
  return Math.exp(logChoose(col1, a) + logChoose(n - col1, row1 - a) - logChoose(n, row1));
}

export function chiSquareIndependence(table: number[][]) {
  const rows = table.length, cols = table[0]?.length || 0;
  if (rows < 2 || cols < 2) return null;
  const rowSums = table.map(row => row.reduce((sum, value) => sum + value, 0));
  const colSums = Array.from({ length: cols }, (_, j) => table.reduce((sum, row) => sum + row[j], 0));
  const n = rowSums.reduce((sum, value) => sum + value, 0);
  if (!n) return null;
  let chi = 0;
  let minExpected = Infinity;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const expected = rowSums[i] * colSums[j] / n;
    minExpected = Math.min(minExpected, expected);
    if (expected > 0) chi += (table[i][j] - expected) ** 2 / expected;
  }
  const df = (rows - 1) * (cols - 1);
  const v = Math.sqrt(chi / (n * Math.min(rows - 1, cols - 1)));
  return { test: "Chi-square test", statistic: chi, df, p: chiSquareP(chi, df), v, n, minExpected, rowSums, colSums };
}

export function fisherExact2x2(table: number[][]) {
  if (table.length !== 2 || table[0].length !== 2 || table[1].length !== 2) return null;
  const [[a, b], [c, d]] = table;
  const row1 = a + b, row2 = c + d, col1 = a + c, n = row1 + row2;
  if (!n) return null;
  const observed = hypergeometricP(a, row1, col1, n);
  const minA = Math.max(0, row1 - (n - col1));
  const maxA = Math.min(row1, col1);
  let p = 0;
  for (let x = minA; x <= maxA; x++) {
    const px = hypergeometricP(x, row1, col1, n);
    if (px <= observed + 1e-12) p += px;
  }
  const or = b * c ? (a * d) / (b * c) : a * d === 0 ? NaN : Infinity;
  return { test: "Fisher's exact test", statistic: or, df: 1, p: Math.min(1, p), v: or, n, minExpected: 0 };
}

export function oddsRatio(table: number[][]) {
  if (table.length !== 2 || table[0].length !== 2) return NaN;
  let [[a, b], [c, d]] = table;
  if ([a, b, c, d].some(value => value === 0)) { a += 0.5; b += 0.5; c += 0.5; d += 0.5; }
  return (a * d) / (b * c);
}

export function mcNemar(beforeYesAfterNo: number, beforeNoAfterYes: number) {
  const b = beforeYesAfterNo, c = beforeNoAfterYes;
  const n = b + c;
  if (n === 0) return { test: "McNemar test", statistic: 0, p: 1, or: NaN };
  if (n < 25) {
    let p = 0;
    const k = Math.min(b, c);
    for (let i = 0; i <= k; i++) p += Math.exp(logChoose(n, i) - n * Math.log(2));
    return { test: "Exact McNemar", statistic: k, p: Math.min(1, 2 * p), or: c ? b / c : Infinity };
  }
  const statistic = (Math.abs(b - c) - 1) ** 2 / n;
  return { test: "McNemar test", statistic, p: chiSquareP(statistic, 1), or: c ? b / c : Infinity };
}

export function cronbachAlpha(items: number[][]) {
  const k = items.length;
  if (k < 3) return null;
  const n = items[0]?.length || 0;
  if (n < 3 || items.some(item => item.length !== n)) return null;
  const itemVars = items.map(item => variance(item));
  const totals = Array.from({ length: n }, (_, i) => items.reduce((sum, item) => sum + item[i], 0));
  const totalVar = variance(totals);
  if (!totalVar) return { alpha: NaN, k, n };
  const alpha = (k / (k - 1)) * (1 - itemVars.reduce((sum, value) => sum + value, 0) / totalVar);
  return { alpha, k, n };
}
