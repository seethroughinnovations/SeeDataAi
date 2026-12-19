import type { Answer, Field, InferentialBrief, ReportChart, ReportTable } from "@/lib/types";
import { fmt } from "@/server/analytics/stats";

export interface InferentialSample { submittedAt: string; answers: Record<string, Answer> }
export interface InferentialFormDataset {
  id: string;
  title: string;
  fields: Field[];
  total: number;
  samples: InferentialSample[];
}
export interface InferentialDataset {
  surveyName: string;
  surveyDescription: string;
  formId: string | null;
  forms: InferentialFormDataset[];
  brief?: InferentialBrief;
}

export interface Row {
  formId: string;
  formTitle: string;
  submittedAt: string;
  answers: Record<string, Answer>;
}

export interface NumericField { key: string; label: string; formTitle: string; values: (number | null)[] }
export interface CategoryField { key: string; label: string; formTitle: string; values: (string | null)[]; options: string[] }

export const WHICH_TEST: ReportTable = {
  title: "Which test, and why",
  description: "Tests are chosen from the question type and data. If assumptions fail, the listed alternative is used.",
  headers: ["Question type", "Data", "Test used", "If assumptions fail"],
  rows: [
    ["Before vs after, same people", "Numeric", "Paired t-test", "Wilcoxon signed-rank"],
    ["Before vs after, same people", "Yes/No", "McNemar test", "Exact McNemar"],
    ["Two separate groups", "Numeric", "Independent t-test", "Mann-Whitney U"],
    ["Three or more groups", "Numeric", "One-way ANOVA (+ post-hoc)", "Kruskal-Wallis"],
    ["Two categorical variables", "Categories", "Chi-square test", "Fisher's exact"],
    ["Two numeric variables", "Numeric", "Pearson correlation", "Spearman correlation"],
    ["Several predictors of a numeric outcome", "Numeric", "Linear regression", "Robust or transformed model"],
    ["Several predictors of a yes/no outcome", "Yes/No", "Logistic regression", "Penalised or exact model"],
    ["Change vs a comparison group", "Numeric", "Difference-in-differences or ANCOVA", "Describe why a valid alternative could not be run"],
  ],
};

const PROFILE_RE = /\b(gender|sex|age|location|urban|rural|region|district|site|company size|department)\b/i;
const GROUP_RE = /\b(gender|sex|group|location|urban|rural|company size|department|channel|arm|treatment|intervention)\b/i;
const ID_RE = /\b(participant|respondent|unique|employee|person|case).{0,12}(id|code|number)\b|\b(id|code)$/i;
const PRE_RE = /\b(pre|before|baseline|wave\s*1|t1)\b/i;
const POST_RE = /\b(post|after|endline|follow[-\s]?up|wave\s*2|t2)\b/i;
const YES_RE = /^(yes|true|1)$/i;
const NO_RE = /^(no|false|0)$/i;
const INTERVENTION_RE = /\b(intervention|treatment|programme|program|exposed)\b/i;
const COMPARISON_RE = /\b(comparison|control|usual care|unexposed)\b/i;

export function asNumber(value: Answer | undefined) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export function asCategory(value: Answer | undefined) {
  if (Array.isArray(value)) return value.length ? value.join(", ") : null;
  if (value === undefined || value === null || value === "") return null;
  return String(value);
}

export function isNumericField(field: Field) {
  return field.type === "number" || field.type === "rating";
}

export function isCategoryField(field: Field) {
  return field.type === "select" || field.type === "radio" || field.type === "checkbox";
}

export function fieldLabel(formTitle: string, field: Field, multi: boolean) {
  return multi ? `${formTitle}: ${field.label}` : field.label;
}

export function collectRows(dataset: InferentialDataset) {
  const rows: Row[] = [];
  for (const form of dataset.forms) {
    for (const sample of form.samples) rows.push({ formId: form.id, formTitle: form.title, submittedAt: sample.submittedAt, answers: sample.answers });
  }
  return rows;
}

export function numericFields(dataset: InferentialDataset, rows: Row[]): NumericField[] {
  const multi = dataset.forms.length > 1;
  const fields: NumericField[] = [];
  for (const form of dataset.forms) {
    for (const field of form.fields) {
      if (!isNumericField(field) || field.hidden) continue;
      fields.push({
        key: `${form.id}:${field.id}`,
        label: fieldLabel(form.title, field, multi),
        formTitle: form.title,
        values: rows.map(row => row.formId === form.id ? asNumber(row.answers[field.id]) : null),
      });
    }
  }
  return fields;
}

export function categoryFields(dataset: InferentialDataset, rows: Row[]): CategoryField[] {
  const multi = dataset.forms.length > 1;
  const fields: CategoryField[] = [];
  for (const form of dataset.forms) {
    for (const field of form.fields) {
      if (!isCategoryField(field) || field.hidden) continue;
      const values = rows.map(row => row.formId === form.id ? asCategory(row.answers[field.id]) : null);
      const options = field.options?.length ? field.options : [...new Set(values.filter((value): value is string => Boolean(value)))];
      fields.push({ key: `${form.id}:${field.id}`, label: fieldLabel(form.title, field, multi), formTitle: form.title, values, options });
    }
  }
  return fields;
}

export function completeNumeric(field: NumericField) {
  return field.values.filter((value): value is number => value !== null);
}

export function groupValues(outcome: NumericField, group: CategoryField) {
  const buckets = new Map<string, number[]>();
  outcome.values.forEach((value, index) => {
    const label = group.values[index];
    if (value === null || !label) return;
    const list = buckets.get(label) || [];
    list.push(value);
    buckets.set(label, list);
  });
  return [...buckets.entries()].map(([name, values]) => ({ name, values })).filter(groupItem => groupItem.values.length >= 2);
}

export function pickGrouping(fields: CategoryField[], outcomes: NumericField[]) {
  const scored = fields.map(field => {
    const used = outcomes[0] ? groupValues(outcomes[0], field) : [];
    const groups = field.options.length || new Set(field.values.filter(Boolean)).size;
    let score = 0;
    if (GROUP_RE.test(field.label)) score += 5;
    if (groups >= 2 && groups <= 6) score += 3;
    if (used.length >= 2) score += 4;
    if (field.values.filter(Boolean).length >= 6) score += 1;
    return { field, score, groups: used.length };
  }).filter(item => item.groups >= 2).sort((a, b) => b.score - a.score);
  return scored[0]?.field;
}

export function pickOutcomes(fields: NumericField[]) {
  const usable = fields.filter(field => completeNumeric(field).length >= 3 && !/\bage\b/i.test(field.label));
  const ratings = usable.filter(field => !/days|time|count|number/i.test(field.label));
  const chosen = (ratings.length ? ratings : usable).slice(0, 4);
  return chosen.length ? chosen : usable.slice(0, 3);
}

export function fieldsByBriefKeys<T extends { key: string; label: string }>(fields: T[], keys?: string[]) {
  if (!keys?.length) return [];
  const matched: T[] = [];
  for (const key of keys) {
    const lower = key.toLowerCase();
    const field = fields.find(item => item.key.toLowerCase() === lower || item.label.toLowerCase() === lower);
    if (field && !matched.some(item => item.key === field.key)) matched.push(field);
  }
  return matched;
}

export function yesNoField(field: CategoryField) {
  const options = field.options.length ? field.options : [...new Set(field.values.filter((value): value is string => Boolean(value)))];
  if (options.length === 2) return { field, yes: options.find(option => YES_RE.test(option)) || options[0], no: options.find(option => NO_RE.test(option)) || options[1] };
  if (options.some(option => YES_RE.test(option)) && options.some(option => NO_RE.test(option))) {
    return { field, yes: options.find(option => YES_RE.test(option))!, no: options.find(option => NO_RE.test(option))! };
  }
  return null;
}

export function contingency(rowField: CategoryField, colField: CategoryField, rowWanted?: string) {
  const rowLabels = rowWanted ? [rowWanted, "Other"] : [...new Set(rowField.values.filter((value): value is string => Boolean(value)))].slice(0, 6);
  const colLabels = [...new Set(colField.values.filter((value): value is string => Boolean(value)))].slice(0, 6);
  if (rowLabels.length < 2 || colLabels.length < 2) return null;
  const table = rowLabels.map(() => colLabels.map(() => 0));
  rowField.values.forEach((rowValue, index) => {
    const colValue = colField.values[index];
    if (!rowValue || !colValue) return;
    const i = rowWanted ? (rowValue === rowWanted ? 0 : 1) : rowLabels.indexOf(rowValue);
    const j = colLabels.indexOf(colValue);
    if (i >= 0 && j >= 0) table[i][j] += 1;
  });
  return { rowLabels, colLabels, table };
}

export function percent(n: number, d: number) {
  return d ? `${fmt(100 * n / d, 1)}%` : "—";
}

export function profileCharts(fields: CategoryField[], n: number): { table: ReportTable; charts: ReportChart[] } {
  const profile = fields.filter(field => PROFILE_RE.test(field.label)).slice(0, 4);
  const chosen = profile.length ? profile : fields.slice(0, 3);
  const rows: string[][] = [];
  const charts: ReportChart[] = [];
  for (const field of chosen) {
    const counts = new Map<string, number>();
    field.values.forEach(value => { if (value) counts.set(value, (counts.get(value) || 0) + 1); });
    const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const answered = entries.reduce((sum, [, count]) => sum + count, 0);
    for (const [category, count] of entries) rows.push([field.label, category, String(count), percent(count, answered)]);
    if (entries.length) {
      charts.push({
        title: field.label,
        subtitle: "Sample profile",
        type: entries.length <= 4 ? "doughnut" : "bar",
        metricLabel: "Responses",
        labels: entries.map(([label]) => label),
        values: entries.map(([, count]) => count),
        insight: `${answered} of ${n} analysed responses answered ${field.label}.`,
      });
    }
  }
  if (!rows.length) rows.push(["Responses", "Analysed sample", String(n), "100%"]);
  return {
    table: { title: "4.1 Sample profile", description: "Counts and percentages use answered responses for each characteristic.", headers: ["Characteristic", "Category", "n", "%"], rows },
    charts,
  };
}
