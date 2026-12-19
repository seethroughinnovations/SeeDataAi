import { mean } from "./descriptive";
import { chiSquareP, fP, normalTwoTail, studentTTwoTail, tCritical } from "./distributions";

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
