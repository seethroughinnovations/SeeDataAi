import type { CategoryField, NumericField, Row } from "./dataset";
import { fmt, fmtP } from "@/server/analytics/stats";

export const PROFILE_RE = /\b(gender|sex|age|location|urban|rural|region|district|site|company size|department)\b/i;
export const GROUP_RE = /\b(gender|sex|group|location|urban|rural|company size|department|channel|arm|treatment|intervention)\b/i;
export const ID_RE = /\b(participant|respondent|unique|employee|person|case).{0,12}(id|code|number)\b|\b(id|code)$/i;
export const PRE_RE = /\b(pre|before|baseline|wave\s*1|t1)\b/i;
export const POST_RE = /\b(post|after|endline|follow[-\s]?up|wave\s*2|t2)\b/i;
export const YES_RE = /^(yes|true|1)$/i;
export const NO_RE = /^(no|false|0)$/i;
export const INTERVENTION_RE = /\b(intervention|treatment|programme|program|exposed)\b/i;
export const COMPARISON_RE = /\b(comparison|control|usual care|unexposed)\b/i;

export function percent(n: number, d: number) {
  return d ? `${fmt(100 * n / d, 1)}%` : "—";
}

export function ciText(low: number, high: number) {
  return `${fmt(low)} to ${fmt(high)}`;
}

export function significant(p: number, alpha: number) {
  return Number.isFinite(p) && p < alpha;
}

export function decision(p: number, alpha: number) {
  return significant(p, alpha) ? "Reject H0" : "Fail to reject H0";
}

export function dateRange(rows: Row[]) {
  const dates = rows.map(row => row.submittedAt).filter(Boolean).sort();
  if (!dates.length) return { start: "Not recorded", end: "Not recorded" };
  return { start: dates[0].slice(0, 10), end: dates[dates.length - 1].slice(0, 10) };
}

export function findPairs(numeric: NumericField[]) {
  const pairs: { pre: NumericField; post: NumericField; label: string }[] = [];
  for (const pre of numeric) {
    if (!PRE_RE.test(pre.label)) continue;
    const stem = pre.label.replace(PRE_RE, "").replace(/[:\-]/g, " ").trim().toLowerCase();
    const post = numeric.find(candidate => candidate !== pre && POST_RE.test(candidate.label) && candidate.formTitle === pre.formTitle && candidate.label.replace(POST_RE, "").replace(/[:\-]/g, " ").trim().toLowerCase() === stem);
    if (post) pairs.push({ pre, post, label: stem || `${pre.label} / ${post.label}` });
  }
  return pairs;
}

export function pairedComplete(pre: NumericField, post: NumericField) {
  const preVals: number[] = [], postVals: number[] = [];
  pre.values.forEach((value, index) => {
    const other = post.values[index];
    if (value !== null && other !== null) { preVals.push(value); postVals.push(other); }
  });
  return { preVals, postVals };
}

export function defaultReadingPaired(label: string, pre: number, post: number, diff: number, low: number, high: number, test: string, stat: number, df: string, p: number, effect: string, alpha: number) {
  const direction = diff >= 0 ? "rose" : "fell";
  const sig = significant(p, alpha);
  return `Mean ${label} ${direction} from ${fmt(pre)} to ${fmt(post)} (difference ${fmt(diff)}, 95% CI ${ciText(low, high)}; ${test} ${df} = ${fmt(stat)}, p ${p < 0.001 ? "< 0.001" : `= ${fmtP(p)}`}). ${sig ? `The change is statistically significant and the effect is ${effect}.` : `The change is not statistically significant, so we cannot conclude that ${label} changed.`}`;
}
