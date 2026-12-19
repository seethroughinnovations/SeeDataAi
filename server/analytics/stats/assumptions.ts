import { chiSquareP, fP } from "./distributions";
import { mean, median, sd } from "./descriptive";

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
