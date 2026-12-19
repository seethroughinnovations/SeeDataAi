/** Deterministic statistical helpers for inferential survey reports. */

const EPS = 1e-12;
const MAX_ITER = 200;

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

export function fmt(value: number, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs !== 0 && (abs < 0.001 || abs >= 1e6)) return value.toExponential(2);
  return value.toFixed(digits);
}

export function fmtP(p: number) {
  if (!Number.isFinite(p)) return "—";
  if (p < 0.001) return "< 0.001";
  return p.toFixed(3);
}

export function interpretD(d: number) {
  const abs = Math.abs(d);
  if (!Number.isFinite(abs)) return "not estimated";
  if (abs < 0.2) return "negligible";
  if (abs < 0.5) return "small";
  if (abs < 0.8) return "moderate";
  return "large";
}

export function interpretR(r: number) {
  const abs = Math.abs(r);
  if (!Number.isFinite(abs)) return "not estimated";
  if (abs < 0.1) return "negligible";
  if (abs < 0.3) return "weak";
  if (abs < 0.5) return "moderate";
  return "strong";
}

export function interpretEta(eta: number) {
  if (!Number.isFinite(eta)) return "not estimated";
  if (eta < 0.01) return "negligible";
  if (eta < 0.06) return "small";
  if (eta < 0.14) return "moderate";
  return "large";
}

export function interpretAlpha(alpha: number) {
  if (!Number.isFinite(alpha)) return "not estimated";
  if (alpha < 0.6) return "Below 0.6 poor";
  if (alpha < 0.7) return "0.6-0.7 acceptable";
  return "above 0.7 good";
}

function logGamma(z: number): number {
  const cof = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const c of cof) ser += c / ++y;
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}

function gammaSeries(a: number, x: number) {
  let ap = a;
  let sum = 1 / a;
  let del = sum;
  for (let n = 1; n <= MAX_ITER; n++) {
    ap += 1;
    del *= x / ap;
    sum += del;
    if (Math.abs(del) < Math.abs(sum) * EPS) break;
  }
  return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
}

function gammaCF(a: number, x: number) {
  let b = x + 1 - a;
  let c = 1 / EPS;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= MAX_ITER; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < EPS) d = EPS;
    c = b + an / c;
    if (Math.abs(c) < EPS) c = EPS;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

function regularizedGammaP(a: number, x: number) {
  if (x <= 0) return 0;
  if (x < a + 1) return gammaSeries(a, x);
  return 1 - gammaCF(a, x);
}

function betaCF(a: number, b: number, x: number) {
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - qab * x / qap;
  if (Math.abs(d) < EPS) d = EPS;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAX_ITER; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < EPS) d = EPS;
    c = 1 + aa / c;
    if (Math.abs(c) < EPS) c = EPS;
    d = 1 / d;
    h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < EPS) d = EPS;
    c = 1 + aa / c;
    if (Math.abs(c) < EPS) c = EPS;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularizedBeta(x: number, a: number, b: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return bt * betaCF(a, b, x) / a;
  return 1 - bt * betaCF(b, a, 1 - x) / b;
}

export function studentTTwoTail(t: number, df: number) {
  if (!Number.isFinite(t) || df <= 0) return NaN;
  const x = df / (df + t * t);
  return regularizedBeta(x, df / 2, 0.5);
}

export function chiSquareP(stat: number, df: number) {
  if (!Number.isFinite(stat) || df <= 0) return NaN;
  if (stat <= 0) return 1;
  return 1 - regularizedGammaP(df / 2, stat / 2);
}

export function fP(stat: number, df1: number, df2: number) {
  if (!Number.isFinite(stat) || df1 <= 0 || df2 <= 0) return NaN;
  if (stat <= 0) return 1;
  const x = df2 / (df2 + df1 * stat);
  return regularizedBeta(x, df2 / 2, df1 / 2);
}

export function normalTwoTail(z: number) {
  if (!Number.isFinite(z)) return NaN;
  const abs = Math.abs(z);
  const t = 1 / (1 + 0.3275911 * abs / Math.SQRT2);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(abs * abs) / 2);
  return Math.max(0, Math.min(1, 1 - erf));
}

export function tCritical(df: number, alpha = 0.05) {
  if (df <= 0) return NaN;
  let lo = 0;
  let hi = 100;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (studentTTwoTail(mid, df) > alpha) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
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

function tieCorrection(values: number[]) {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  let ties = 0;
  for (const count of counts.values()) if (count > 1) ties += count ** 3 - count;
  return ties;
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

export function jarqueBera(values: number[]) {
  const n = values.length;
  if (n < 8) return { method: "Jarque-Bera", p: NaN, note: "Too few values for a reliable normality test." };
  const m = mean(values);
  const s = sd(values, false);
  if (!s) return { method: "Jarque-Bera", p: 1, note: "No variation." };
  let skew = 0;
  let kurt = 0;
  for (const value of values) {
    const z = (value - m) / s;
    skew += z ** 3;
    kurt += z ** 4;
  }
  skew /= n;
  kurt = kurt / n;
  const jb = n / 6 * (skew ** 2 + ((kurt - 3) ** 2) / 4);
  return { method: "Jarque-Bera", p: chiSquareP(jb, 2), note: "" };
}

export function levene(groups: number[][]) {
  const usable = groups.filter(group => group.length >= 2);
  if (usable.length < 2) return { stat: NaN, df1: NaN, df2: NaN, p: NaN };
  const deviations = usable.map(group => {
    const med = median(group);
    return group.map(value => Math.abs(value - med));
  });
  const all = deviations.flat();
  const grand = mean(all);
  const k = deviations.length;
  const n = all.length;
  let ssb = 0;
  let ssw = 0;
  for (const group of deviations) {
    const m = mean(group);
    ssb += group.length * (m - grand) ** 2;
    ssw += group.reduce((sum, value) => sum + (value - m) ** 2, 0);
  }
  const df1 = k - 1;
  const df2 = n - k;
  const stat = df2 > 0 && ssw > 0 ? (ssb / df1) / (ssw / df2) : NaN;
  return { stat, df1, df2, p: fP(stat, df1, df2) };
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

function invert(matrix: number[][]) {
  const n = matrix.length;
  const aug = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => i === j ? 1 : 0)]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(aug[r][i]) > Math.abs(aug[pivot][i])) pivot = r;
    if (Math.abs(aug[pivot][i]) < 1e-10) return null;
    [aug[i], aug[pivot]] = [aug[pivot], aug[i]];
    const div = aug[i][i];
    for (let c = 0; c < 2 * n; c++) aug[i][c] /= div;
    for (let r = 0; r < n; r++) if (r !== i) {
      const factor = aug[r][i];
      for (let c = 0; c < 2 * n; c++) aug[r][c] -= factor * aug[i][c];
    }
  }
  return aug.map(row => row.slice(n));
}

export interface RegressionCoefficient { name: string; reference: string; estimate: number; ciLow: number; ciHigh: number; p: number; vif?: number }
export interface LinearRegressionResult {
  n: number; r2: number; adjR2: number; f: number; df1: number; df2: number; modelP: number;
  coefficients: RegressionCoefficient[];
}

export function linearRegression(y: number[], predictors: { name: string; reference: string; values: number[] }[]): LinearRegressionResult | null {
  const n = y.length;
  const k = predictors.length;
  if (n < k + 3 || predictors.some(predictor => predictor.values.length !== n)) return null;
  const p = k + 1;
  const x = y.map((_, i) => [1, ...predictors.map(predictor => predictor.values[i])]);
  const xtx = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => x.reduce((sum, row) => sum + row[i] * row[j], 0)));
  const inv = invert(xtx);
  if (!inv) return null;
  const xty = Array.from({ length: p }, (_, i) => x.reduce((sum, row, r) => sum + row[i] * y[r], 0));
  const beta = inv.map(row => row.reduce((sum, value, j) => sum + value * xty[j], 0));
  const fitted = x.map(row => row.reduce((sum, value, j) => sum + value * beta[j], 0));
  const resid = y.map((value, i) => value - fitted[i]);
  const sse = resid.reduce((sum, value) => sum + value ** 2, 0);
  const sst = y.reduce((sum, value) => sum + (value - mean(y)) ** 2, 0);
  const df2 = n - p;
  const mse = df2 > 0 ? sse / df2 : NaN;
  const r2 = sst ? 1 - sse / sst : NaN;
  const adjR2 = sst && df2 > 0 ? 1 - (1 - r2) * (n - 1) / df2 : NaN;
  const ssr = sst - sse;
  const f = df2 > 0 && mse > 0 ? (ssr / k) / mse : NaN;
  const coefficients: RegressionCoefficient[] = beta.map((estimate, i) => {
    const se = Math.sqrt(Math.max(0, mse * inv[i][i]));
    const t = se ? estimate / se : NaN;
    const crit = tCritical(df2);
    return {
      name: i === 0 ? "Intercept" : predictors[i - 1].name,
      reference: i === 0 ? "—" : predictors[i - 1].reference,
      estimate, ciLow: estimate - crit * se, ciHigh: estimate + crit * se, p: studentTTwoTail(t, df2),
    };
  });
  const vifs = predictors.map((_, index) => {
    const others = predictors.filter((_, j) => j !== index);
    if (!others.length) return 1;
    const sub = linearRegression(predictors[index].values, others);
    return sub && Number.isFinite(sub.r2) && sub.r2 < 1 ? 1 / (1 - sub.r2) : Infinity;
  });
  coefficients.forEach((coefficient, i) => { if (i > 0) coefficient.vif = vifs[i - 1]; });
  return { n, r2, adjR2, f, df1: k, df2, modelP: fP(f, k, df2), coefficients };
}

export interface LogisticRegressionResult {
  n: number; pseudoR2: number; modelP: number; coefficients: RegressionCoefficient[];
}

export function logisticRegression(y: number[], predictors: { name: string; reference: string; values: number[] }[]): LogisticRegressionResult | null {
  const n = y.length;
  const k = predictors.length;
  if (n < k + 5 || y.some(value => value !== 0 && value !== 1) || predictors.some(predictor => predictor.values.length !== n)) return null;
  if (new Set(y).size < 2) return null;
  const p = k + 1;
  const x = y.map((_, i) => [1, ...predictors.map(predictor => predictor.values[i])]);
  let beta = Array(p).fill(0);
  let inv: number[][] | null = null;
  for (let iter = 0; iter < 25; iter++) {
    const pr = x.map(row => {
      const eta = row.reduce((sum, value, j) => sum + value * beta[j], 0);
      return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, eta))));
    });
    const w = pr.map(value => Math.max(1e-6, value * (1 - value)));
    const xtwx = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => x.reduce((sum, row, r) => sum + row[i] * w[r] * row[j], 0)));
    inv = invert(xtwx);
    if (!inv) return null;
    const gradient = Array.from({ length: p }, (_, i) => x.reduce((sum, row, r) => sum + row[i] * (y[r] - pr[r]), 0));
    const delta = inv.map(row => row.reduce((sum, value, j) => sum + value * gradient[j], 0));
    beta = beta.map((value, i) => value + delta[i]);
    if (delta.every(value => Math.abs(value) < 1e-6)) break;
    if (iter === 24) return null;
  }
  if (!inv) return null;
  const fitted = x.map(row => {
    const eta = row.reduce((sum, value, j) => sum + value * beta[j], 0);
    return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, eta))));
  });
  const ll = y.reduce((sum, value, i) => sum + (value ? Math.log(Math.max(fitted[i], 1e-12)) : Math.log(Math.max(1 - fitted[i], 1e-12))), 0);
  const py = mean(y);
  const ll0 = y.reduce((sum, value) => sum + (value ? Math.log(py) : Math.log(1 - py)), 0);
  const lr = 2 * (ll - ll0);
  const coefficients = beta.map((estimate, i) => {
    const se = Math.sqrt(Math.max(0, inv![i][i]));
    const z = se ? estimate / se : NaN;
    const or = Math.exp(estimate);
    return {
      name: i === 0 ? "Intercept" : predictors[i - 1].name,
      reference: i === 0 ? "—" : predictors[i - 1].reference,
      estimate: or, ciLow: Math.exp(estimate - 1.96 * se), ciHigh: Math.exp(estimate + 1.96 * se), p: normalTwoTail(z),
    };
  });
  return { n, pseudoR2: ll0 ? 1 - ll / ll0 : NaN, modelP: chiSquareP(lr, k), coefficients };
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
