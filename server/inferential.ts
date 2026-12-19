import type {
  Answer, Field, InferentialBrief, InferentialHypothesis, InferentialReport, InferentialResultSection, ReportChart, ReportData, ReportTable,
} from "../lib/types";
import {
  bonferroniAlpha, chiSquareIndependence, cronbachAlpha, fisherExact2x2, fmt, fmtP, histogram, independentTTest,
  interpretAlpha, interpretD, interpretR, jarqueBera, kruskalWallis, levene, linearRegression,
  logisticRegression, mannWhitney, mcNemar, mean, oddsRatio, oneWayAnova, pairedTTest, pearson, sd, spearman,
  summarize, wilcoxonSignedRank,
} from "./stats";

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

interface Row {
  formId: string;
  formTitle: string;
  submittedAt: string;
  answers: Record<string, Answer>;
}

interface NumericField { key: string; label: string; formTitle: string; values: (number | null)[] }
interface CategoryField { key: string; label: string; formTitle: string; values: (string | null)[]; options: string[] }

const WHICH_TEST: ReportTable = {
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

function asNumber(value: Answer | undefined) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function asCategory(value: Answer | undefined) {
  if (Array.isArray(value)) return value.length ? value.join(", ") : null;
  if (value === undefined || value === null || value === "") return null;
  return String(value);
}

function isNumericField(field: Field) {
  return field.type === "number" || field.type === "rating";
}

function isCategoryField(field: Field) {
  return field.type === "select" || field.type === "radio" || field.type === "checkbox";
}

function fieldLabel(formTitle: string, field: Field, multi: boolean) {
  return multi ? `${formTitle}: ${field.label}` : field.label;
}

function collectRows(dataset: InferentialDataset) {
  const rows: Row[] = [];
  for (const form of dataset.forms) {
    for (const sample of form.samples) rows.push({ formId: form.id, formTitle: form.title, submittedAt: sample.submittedAt, answers: sample.answers });
  }
  return rows;
}

function numericFields(dataset: InferentialDataset, rows: Row[]): NumericField[] {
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

function categoryFields(dataset: InferentialDataset, rows: Row[]): CategoryField[] {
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

function completeNumeric(field: NumericField) {
  return field.values.filter((value): value is number => value !== null);
}

function groupValues(outcome: NumericField, group: CategoryField) {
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

function pickGrouping(fields: CategoryField[], outcomes: NumericField[]) {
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

function pickOutcomes(fields: NumericField[]) {
  const usable = fields.filter(field => completeNumeric(field).length >= 3 && !/\bage\b/i.test(field.label));
  const ratings = usable.filter(field => !/days|time|count|number/i.test(field.label));
  const chosen = (ratings.length ? ratings : usable).slice(0, 4);
  return chosen.length ? chosen : usable.slice(0, 3);
}

function fieldsByBriefKeys<T extends { key: string; label: string }>(fields: T[], keys?: string[]) {
  if (!keys?.length) return [];
  const matched: T[] = [];
  for (const key of keys) {
    const lower = key.toLowerCase();
    const field = fields.find(item => item.key.toLowerCase() === lower || item.label.toLowerCase() === lower);
    if (field && !matched.some(item => item.key === field.key)) matched.push(field);
  }
  return matched;
}

function yesNoField(field: CategoryField) {
  const options = field.options.length ? field.options : [...new Set(field.values.filter((value): value is string => Boolean(value)))];
  if (options.length === 2) return { field, yes: options.find(option => YES_RE.test(option)) || options[0], no: options.find(option => NO_RE.test(option)) || options[1] };
  if (options.some(option => YES_RE.test(option)) && options.some(option => NO_RE.test(option))) {
    return { field, yes: options.find(option => YES_RE.test(option))!, no: options.find(option => NO_RE.test(option))! };
  }
  return null;
}

function contingency(rowField: CategoryField, colField: CategoryField, rowWanted?: string) {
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

function percent(n: number, d: number) {
  return d ? `${fmt(100 * n / d, 1)}%` : "—";
}

function ciText(low: number, high: number) {
  return `${fmt(low)} to ${fmt(high)}`;
}

function significant(p: number, alpha: number) {
  return Number.isFinite(p) && p < alpha;
}

function decision(p: number, alpha: number) {
  return significant(p, alpha) ? "Reject H0" : "Fail to reject H0";
}

function dateRange(rows: Row[]) {
  const dates = rows.map(row => row.submittedAt).filter(Boolean).sort();
  if (!dates.length) return { start: "Not recorded", end: "Not recorded" };
  return { start: dates[0].slice(0, 10), end: dates[dates.length - 1].slice(0, 10) };
}

function findPairs(numeric: NumericField[]) {
  const pairs: { pre: NumericField; post: NumericField; label: string }[] = [];
  for (const pre of numeric) {
    if (!PRE_RE.test(pre.label)) continue;
    const stem = pre.label.replace(PRE_RE, "").replace(/[:\-]/g, " ").trim().toLowerCase();
    const post = numeric.find(candidate => candidate !== pre && POST_RE.test(candidate.label) && candidate.formTitle === pre.formTitle && candidate.label.replace(POST_RE, "").replace(/[:\-]/g, " ").trim().toLowerCase() === stem);
    if (post) pairs.push({ pre, post, label: stem || `${pre.label} / ${post.label}` });
  }
  return pairs;
}

function pairedComplete(pre: NumericField, post: NumericField) {
  const preVals: number[] = [], postVals: number[] = [];
  pre.values.forEach((value, index) => {
    const other = post.values[index];
    if (value !== null && other !== null) { preVals.push(value); postVals.push(other); }
  });
  return { preVals, postVals };
}

function profileCharts(fields: CategoryField[], n: number): { table: ReportTable; charts: ReportChart[] } {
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

function defaultReadingPaired(label: string, pre: number, post: number, diff: number, low: number, high: number, test: string, stat: number, df: string, p: number, effect: string, alpha: number) {
  const direction = diff >= 0 ? "rose" : "fell";
  const sig = significant(p, alpha);
  return `Mean ${label} ${direction} from ${fmt(pre)} to ${fmt(post)} (difference ${fmt(diff)}, 95% CI ${ciText(low, high)}; ${test} ${df} = ${fmt(stat)}, p ${p < 0.001 ? "< 0.001" : `= ${fmtP(p)}`}). ${sig ? `The change is statistically significant and the effect is ${effect}.` : `The change is not statistically significant, so we cannot conclude that ${label} changed.`}`;
}

export function analyzeInferential(dataset: InferentialDataset): InferentialReport {
  const rows = collectRows(dataset);
  const analysed = rows.length;
  const total = dataset.forms.reduce((sum, form) => sum + form.total, 0);
  const numeric = numericFields(dataset, rows);
  const categories = categoryFields(dataset, rows);
  const brief = dataset.brief;
  const selectedNumeric = fieldsByBriefKeys(numeric, [...(brief?.outcomeKeys || []), ...(brief?.compareWithKeys || [])]);
  const selectedOutcomes = fieldsByBriefKeys(numeric, brief?.outcomeKeys);
  const selectedCompareCategories = fieldsByBriefKeys(categories, brief?.compareWithKeys);
  const selectedOutcomeCategories = fieldsByBriefKeys(categories, brief?.outcomeKeys);
  const outcomes = (selectedOutcomes.length ? selectedOutcomes : brief ? selectedNumeric.filter(field => brief.outcomeKeys.includes(field.key) || brief.compareWithKeys.includes(field.key)) : pickOutcomes(numeric)).slice(0, 4);
  const grouping = (selectedCompareCategories.find(field => {
    const probe = outcomes[0] || numeric[0];
    return probe ? groupValues(probe, field).length >= 2 : new Set(field.values.filter(Boolean)).size >= 2;
  }) || (brief ? undefined : pickGrouping(categories, outcomes)));
  const groupings = brief
    ? selectedCompareCategories.filter(field => {
        const probe = outcomes[0] || numeric[0];
        return probe ? groupValues(probe, field).length >= 2 : new Set(field.values.filter(Boolean)).size >= 2;
      })
    : grouping ? [grouping] : [];
  const selectedKeys = new Set([...(brief?.outcomeKeys || []), ...(brief?.compareWithKeys || [])]);
  const pairs = brief
    ? findPairs(numeric).filter(pair => selectedKeys.has(pair.pre.key) || selectedKeys.has(pair.post.key) || selectedKeys.has(pair.pre.label) || selectedKeys.has(pair.post.label))
    : findPairs(numeric);
  const period = dateRange(rows);
  const titleBase = dataset.formId ? dataset.forms[0]?.title || dataset.surveyName : dataset.surveyName;
  const generatedDate = new Date().toISOString().slice(0, 10);

  const tests: { name: string; p: number }[] = [];
  const assumptions: string[][] = [];
  const hypotheses: InferentialHypothesis[] = [];
  const hypothesisResults: InferentialReport["interpretation"]["hypotheses"] = [];
  const sections: InferentialResultSection[] = [];
  const mainRows: string[][] = [];
  const limitations = [
    `Analysis used ${analysed} recent responses out of ${total} recorded. Results describe this analysed sample.`,
    "Without a documented sampling design, findings should not be treated as population estimates.",
  ];

  const profile = profileCharts(categories, analysed);

  // 4.2 paired pre/post
  const pairedRows: string[][] = [];
  const pairedCharts: ReportChart[] = [];
  let pairedReading = "";
  for (const pair of pairs.slice(0, 3)) {
    const { preVals, postVals } = pairedComplete(pair.pre, pair.post);
    if (preVals.length < 3) continue;
    const diffs = postVals.map((value, i) => value - preVals[i]);
    const normality = jarqueBera(diffs);
    const useParametric = !Number.isFinite(normality.p) || normality.p >= 0.05;
    assumptions.push([
      pair.label,
      "Normality of differences",
      `${normality.method}${Number.isFinite(normality.p) ? `, p = ${fmtP(normality.p)}` : ""}`,
      useParametric ? "Met" : "Not met",
      useParametric ? "Used parametric" : "Switched to Wilcoxon signed-rank",
    ]);
    if (useParametric) {
      const test = pairedTTest(preVals, postVals);
      if (!test) continue;
      const pct = test.mean1 ? (test.diff / test.mean1) * 100 : NaN;
      pairedRows.push([pair.label, String(test.n1), `${fmt(test.mean1)} (${fmt(test.sd1)})`, `${fmt(test.mean2)} (${fmt(test.sd2)})`, `${fmt(test.diff)} (${ciText(test.ciLow, test.ciHigh)})`, Number.isFinite(pct) ? `${fmt(pct, 1)}%` : "—", fmt(test.statistic), fmt(test.df, 1), fmtP(test.p), fmt(test.d)]);
      tests.push({ name: `paired ${pair.label}`, p: test.p });
      if (!pairedReading) pairedReading = defaultReadingPaired(pair.label, test.mean1, test.mean2, test.diff, test.ciLow, test.ciHigh, "t", test.statistic, `(${fmt(test.df, 0)})`, test.p, `${interpretD(test.d)} (d = ${fmt(test.d)})`, 0.05);
      const preSum = summarize(preVals), postSum = summarize(postVals);
      pairedCharts.push({
        title: `${pair.label}: pre and post means`,
        subtitle: "Means with 95% confidence intervals",
        type: "groupedBar",
        metricLabel: pair.label,
        labels: ["Pre", "Post"],
        values: [preSum.mean, postSum.mean],
        errors: [preSum.mean - preSum.ciLow, postSum.mean - postSum.ciLow],
        insight: pairedReading,
      });
    } else {
      const test = wilcoxonSignedRank(preVals, postVals);
      if (!test) continue;
      const preMean = mean(preVals), postMean = mean(postVals), diff = postMean - preMean;
      pairedRows.push([pair.label, String(test.n1), `${fmt(preMean)} (${fmt(sd(preVals))})`, `${fmt(postMean)} (${fmt(sd(postVals))})`, `${fmt(diff)} (rank test)`, preMean ? `${fmt(100 * diff / preMean, 1)}%` : "—", fmt(test.statistic), "—", fmtP(test.p), `r = ${fmt(test.r)}`]);
      tests.push({ name: `wilcoxon ${pair.label}`, p: test.p });
      if (!pairedReading) pairedReading = `Median-sensitive change in ${pair.label} was tested with Wilcoxon signed-rank (W = ${fmt(test.statistic)}, p = ${fmtP(test.p)}, r = ${fmt(test.r)}). ${significant(test.p, 0.05) ? "The change is statistically significant." : `We cannot conclude that ${pair.label} changed.`}`;
    }
  }
  if (pairedRows.length) {
    hypotheses.push({ id: "H1", question: `Did ${pairs[0].label} change after the programme?`, h0: `There is no change in mean ${pairs[0].label} between pre and post.`, h1: `Mean ${pairs[0].label} differs between pre and post.` });
    const firstP = tests.find(test => test.name.includes(pairs[0].label))?.p ?? NaN;
    hypothesisResults.push({ hypothesis: `H1: ${pairs[0].label} changed from pre to post`, result: `p = ${fmtP(firstP)}`, decision: decision(firstP, 0.05) });
    sections.push({
      id: "4.2",
      title: "4.2 Before vs after (paired t-test or Wilcoxon)",
      tables: [{ title: "Before vs after", description: "% change = (Post − Pre) ÷ Pre × 100.", headers: ["Outcome", "n pairs", "Pre mean (SD)", "Post mean (SD)", "Mean difference (95% CI)", "% change", "t or Z", "df", "p-value", "Effect size (d)"], rows: pairedRows }],
      charts: pairedCharts,
      reading: pairedReading,
      notes: ["% change = (Post − Pre) ÷ Pre × 100."],
    });
  }

  // 4.3 / 4.4 group comparisons
  for (const grouping of groupings) {
    if (!outcomes.length) continue;
    const groupCount = groupValues(outcomes[0], grouping).length;
    if (groupCount === 2) {
      const tableRows: string[][] = [];
      const charts: ReportChart[] = [];
      let reading = "";
      for (const outcome of outcomes) {
        const groups = groupValues(outcome, grouping);
        if (groups.length !== 2) continue;
        const normalityA = jarqueBera(groups[0].values);
        const normalityB = jarqueBera(groups[1].values);
        const variance = levene(groups.map(group => group.values));
        const normalOk = [normalityA, normalityB].every(item => !Number.isFinite(item.p) || item.p >= 0.05);
        const equalVar = !Number.isFinite(variance.p) || variance.p >= 0.05;
        assumptions.push([`${outcome.label} by ${grouping.label}`, "Normality of residuals / groups", `Jarque-Bera p = ${fmtP(normalityA.p)} / ${fmtP(normalityB.p)}`, normalOk ? "Met" : "Not met", normalOk ? "Used parametric" : "Switched to Mann-Whitney U"]);
        assumptions.push([`${outcome.label} by ${grouping.label}`, "Equal variances", `Levene's test, p = ${fmtP(variance.p)}`, equalVar ? "Met" : "Not met", equalVar ? "Standard" : "Welch correction"]);
        if (normalOk) {
          const test = independentTTest(groups[0].values, groups[1].values, !equalVar);
          if (!test) continue;
          tableRows.push([outcome.label, `${test.n1}, ${fmt(test.mean1)} (${fmt(test.sd1)})`, `${test.n2}, ${fmt(test.mean2)} (${fmt(test.sd2)})`, `${fmt(test.diff)} (${ciText(test.ciLow, test.ciHigh)})`, fmt(test.statistic), fmtP(test.p), fmt(test.d)]);
          tests.push({ name: `groups ${outcome.label}`, p: test.p });
          if (!reading) reading = `${groups[0].name} scored ${test.diff >= 0 ? "higher" : "lower"} than ${groups[1].name} on ${outcome.label} by ${fmt(Math.abs(test.diff))} points (t = ${fmt(test.statistic)}, p = ${fmtP(test.p)}, d = ${fmt(test.d)}). ${significant(test.p, 0.05) ? "This difference is statistically significant." : "The groups did not differ significantly."}`;
          const a = summarize(groups[0].values), b = summarize(groups[1].values);
          charts.push({
            title: `${outcome.label} by ${grouping.label}`,
            subtitle: "Group means with 95% confidence intervals",
            type: "groupedBar",
            metricLabel: outcome.label,
            labels: [groups[0].name, groups[1].name],
            values: [a.mean, b.mean],
            errors: [a.mean - a.ciLow, b.mean - b.ciLow],
            insight: reading,
          });
          mainRows.push([outcome.label, fmt(test.mean1), fmt(test.mean2), `${fmt(test.diff)} (${test.mean2 ? fmt(100 * test.diff / test.mean2, 1) : "—"}%)`, test.test, fmtP(test.p), `d = ${fmt(test.d)}`, significant(test.p, 0.05) ? "Significant" : "Not significant"]);
        } else {
          const test = mannWhitney(groups[0].values, groups[1].values);
          if (!test) continue;
          tableRows.push([outcome.label, `${test.n1}, ${fmt(mean(groups[0].values))} (${fmt(sd(groups[0].values))})`, `${test.n2}, ${fmt(mean(groups[1].values))} (${fmt(sd(groups[1].values))})`, `${fmt(mean(groups[0].values) - mean(groups[1].values))} (rank test)`, fmt(test.statistic), fmtP(test.p), `r = ${fmt(test.r)}`]);
          tests.push({ name: `mw ${outcome.label}`, p: test.p });
          if (!reading) reading = `${groups[0].name} and ${groups[1].name} were compared on ${outcome.label} with Mann-Whitney U = ${fmt(test.statistic)}, p = ${fmtP(test.p)}, r = ${fmt(test.r)}. ${significant(test.p, 0.05) ? "This difference is statistically significant." : "The groups did not differ significantly."}`;
          mainRows.push([outcome.label, fmt(mean(groups[0].values)), fmt(mean(groups[1].values)), fmt(mean(groups[0].values) - mean(groups[1].values)), test.test, fmtP(test.p), `r = ${fmt(test.r)}`, significant(test.p, 0.05) ? "Significant" : "Not significant"]);
        }
      }
      if (tableRows.length) {
        const names = groupValues(outcomes[0], grouping);
        hypotheses.push({ id: hypotheses.length ? `H${hypotheses.length + 1}` : "H1", question: `Do ${names[0]?.name} and ${names[1]?.name} differ in ${outcomes[0].label}?`, h0: `There is no difference in mean ${outcomes[0].label} between groups.`, h1: `Mean ${outcomes[0].label} differs between groups.` });
        const p = tests[tests.length - 1]?.p ?? NaN;
        hypothesisResults.push({ hypothesis: `${hypotheses[hypotheses.length - 1].id}: groups differ on ${outcomes[0].label}`, result: `p = ${fmtP(p)}`, decision: decision(p, 0.05) });
        sections.push({
          id: sections.some(section => section.id === "4.3") ? `4.3.${sections.filter(section => section.id.startsWith("4.3")).length + 1}` : "4.3",
          title: "4.3 Comparing two groups (independent t-test or Mann-Whitney U)",
          tables: [{ title: `Two-group comparison by ${grouping.label}`, description: `Group A = ${names[0]?.name}; Group B = ${names[1]?.name}.`, headers: ["Outcome", "Group A: n, mean (SD)", "Group B: n, mean (SD)", "Difference (95% CI)", "t or U", "p-value", "Effect size (d)"], rows: tableRows }],
          charts,
          reading,
        });
      }
    } else if (groupCount >= 3) {
      const outcome = outcomes[0];
      const groups = groupValues(outcome, grouping);
      const variance = levene(groups.map(group => group.values));
      const normalOk = groups.every(group => { const check = jarqueBera(group.values); return !Number.isFinite(check.p) || check.p >= 0.05; });
      const equalVar = !Number.isFinite(variance.p) || variance.p >= 0.05;
      assumptions.push([`${outcome.label} across ${grouping.label}`, "Normality within groups", "Jarque-Bera on each group", normalOk ? "Met" : "Not met", normalOk ? "Used parametric" : "Switched to Kruskal-Wallis"]);
      assumptions.push([`${outcome.label} across ${grouping.label}`, "Equal variances", `Levene's test, p = ${fmtP(variance.p)}`, equalVar ? "Met" : "Not met", equalVar ? "Standard" : "Interpret ANOVA cautiously"]);
      const test = normalOk && equalVar ? oneWayAnova(groups) : kruskalWallis(groups);
      if (test) {
        tests.push({ name: `multi ${outcome.label}`, p: test.p });
        const posthoc: string[][] = [];
        const alphaAdj = bonferroniAlpha(groups.length * (groups.length - 1) / 2);
        for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
          if (test.test === "One-way ANOVA") {
            const pair = independentTTest(groups[i].values, groups[j].values, false);
            if (pair) posthoc.push([`${groups[i].name} vs ${groups[j].name}`, fmt(pair.diff), fmtP(Math.min(1, pair.p * (groups.length * (groups.length - 1) / 2)))]);
          } else {
            const pair = mannWhitney(groups[i].values, groups[j].values);
            if (pair) posthoc.push([`${groups[i].name} vs ${groups[j].name}`, fmt(mean(groups[i].values) - mean(groups[j].values)), fmtP(Math.min(1, pair.p * (groups.length * (groups.length - 1) / 2)))]);
          }
        }
        const pairHit = posthoc.find(row => Number(row[2]) < 0.05 || row[2] === "< 0.001");
        hypotheses.push({ id: hypotheses.length ? `H${hypotheses.length + 1}` : "H1", question: `Does ${outcome.label} differ across ${grouping.label} groups?`, h0: `There is no difference in mean ${outcome.label} across groups.`, h1: `Mean ${outcome.label} differs across groups.` });
        hypothesisResults.push({ hypothesis: `${hypotheses[hypotheses.length - 1].id}: ${outcome.label} differs across ${grouping.label}`, result: `${test.test} p = ${fmtP(test.p)}`, decision: decision(test.p, 0.05) });
        const reading = `Mean ${outcome.label} ${significant(test.p, 0.05) ? "differed" : "did not differ significantly"} across ${groups.length} groups (${test.test === "One-way ANOVA" ? `F(${test.df1}, ${test.df2})` : "H"} = ${fmt(test.f)}, p = ${fmtP(test.p)}, η² = ${fmt(test.eta2)}). ${pairHit ? `The difference was between ${pairHit[0]}.` : "No pairwise comparison remained significant after Bonferroni adjustment."} Bonferroni alpha for post-hoc tests was ${fmt(alphaAdj, 3)}.`;
        mainRows.push([outcome.label, fmt(test.groups[0]?.mean ?? NaN), fmt(test.groups[1]?.mean ?? NaN), "See 4.4", test.test, fmtP(test.p), `η² = ${fmt(test.eta2)}`, significant(test.p, 0.05) ? "Significant" : "Not significant"]);
        sections.push({
          id: sections.some(section => section.id === "4.4") ? `4.4.${sections.filter(section => section.id.startsWith("4.4")).length + 1}` : "4.4",
          title: "4.4 Comparing three or more groups (one-way ANOVA or Kruskal-Wallis)",
          tables: [
            { title: `${outcome.label} by ${grouping.label}`, description: "Group means and standard deviations.", headers: ["Group", "n", "Mean (SD)"], rows: test.groups.map(group => [group.name, String(group.n), `${fmt(group.mean)} (${fmt(group.sd)})`]) },
            { title: test.test, description: "Omnibus test across groups.", headers: ["Test", "F or H", "df", "p-value", "Effect size (η²)"], rows: [[test.test, fmt(test.f), test.test === "One-way ANOVA" ? `${test.df1}, ${test.df2}` : String(test.df1), fmtP(test.p), fmt(test.eta2)]] },
            { title: "Post-hoc comparisons (Bonferroni)", description: "Pairwise tests with Bonferroni-adjusted p-values.", headers: ["Pair", "Mean difference", "p (adjusted)"], rows: posthoc },
          ],
          charts: [{
            title: `${outcome.label} by ${grouping.label}`,
            subtitle: "Group means",
            type: "bar",
            metricLabel: outcome.label,
            labels: test.groups.map(group => group.name),
            values: test.groups.map(group => group.mean),
            insight: reading,
          }],
          reading,
        });
      }
    }
  }

  // 4.5 categorical
  const binary = categories.map(yesNoField).find(Boolean);
  const selectedCats = [...selectedOutcomeCategories, ...selectedCompareCategories].filter((field, index, list) => list.findIndex(item => item.key === field.key) === index);
  const catOutcome = selectedOutcomeCategories[0]
    || (!brief ? (binary?.field || categories.find(field => field !== grouping && field.options.length >= 2 && field.options.length <= 5)) : undefined);
  if (grouping && catOutcome && grouping.key !== catOutcome.key) {
    const yn = yesNoField(catOutcome);
    const built = contingency(catOutcome, grouping, yn?.yes);
    if (built) {
      const chi = chiSquareIndependence(built.table);
      if (chi) {
        const useFisher = chi.minExpected < 5 && built.table.length === 2 && built.table[0].length === 2;
        const fisher = useFisher ? fisherExact2x2(built.table) : null;
        const testName = fisher ? fisher.test : chi.test;
        const statistic = fisher ? fisher.statistic : chi.statistic;
        const p = fisher ? fisher.p : chi.p;
        const effect = built.table.length === 2 && built.table[0].length === 2 ? `OR = ${fmt(oddsRatio(built.table))}` : `V = ${fmt(chi.v)}`;
        assumptions.push([`${catOutcome.label} by ${grouping.label}`, "Expected counts of 5 or more", `Minimum expected count = ${fmt(chi.minExpected)}`, chi.minExpected >= 5 ? "Met" : "Not met", chi.minExpected >= 5 ? "Chi-square" : fisher ? "Fisher's exact" : "Chi-square with caution"]);
        tests.push({ name: `cat ${catOutcome.label}`, p });
        const yesLabel = yn?.yes || built.rowLabels[0];
        const groupA = built.colLabels[0], groupB = built.colLabels[1] || built.colLabels[0];
        const aYes = built.table[0][0], aN = chi.colSums[0], bYes = built.table[0][1] || 0, bN = chi.colSums[1] || 0;
        const reading = `${percent(aYes, aN)} of ${groupA} reported ${yesLabel} compared with ${percent(bYes, bN)} of ${groupB} (${testName} = ${fmt(statistic)}, p = ${fmtP(p)}, ${effect}). ${significant(p, 0.05) ? "The association is statistically significant." : "No significant association was found."}`;
        if (!mainRows.length) mainRows.push([catOutcome.label, percent(aYes, aN), percent(bYes, bN), `${percent(aYes, aN)} vs ${percent(bYes, bN)}`, testName, fmtP(p), effect, significant(p, 0.05) ? "Significant" : "Not significant"]);
        hypotheses.push({ id: `H${hypotheses.length + 1}`, question: `Is ${grouping.label} associated with ${catOutcome.label}?`, h0: "There is no association.", h1: "There is an association." });
        hypothesisResults.push({ hypothesis: `H${hypotheses.length}: ${grouping.label} is associated with ${catOutcome.label}`, result: `p = ${fmtP(p)}`, decision: decision(p, 0.05) });
        sections.push({
          id: "4.5",
          title: "4.5 Categorical outcomes (chi-square, Fisher's exact, McNemar)",
          tables: [{
            title: `${catOutcome.label} by ${grouping.label}`,
            description: "Counts and column percentages.",
            headers: ["Variable", "Category", "Group A n (%)", "Group B n (%)", "Test", "Statistic", "p-value", "Effect size"],
            rows: [[catOutcome.label, yesLabel, `${aYes} (${percent(aYes, aN)})`, `${bYes} (${percent(bYes, bN)})`, testName, fmt(statistic), fmtP(p), effect]],
          }],
          charts: [{
            title: `${catOutcome.label} by ${grouping.label}`,
            subtitle: `Percentage by ${grouping.label}`,
            type: "bar",
            metricLabel: "%",
            labels: built.colLabels,
            values: built.colLabels.map((_, j) => chi.colSums[j] ? 100 * built.table[0][j] / chi.colSums[j] : 0),
            insight: reading,
          }],
          reading,
        });
      }
    }
  }

  // paired yes/no McNemar
  const preYes = (brief ? selectedCats : categories).find(field => PRE_RE.test(field.label) && yesNoField(field));
  const postYes = preYes && categories.find(field => field.formTitle === preYes.formTitle && POST_RE.test(field.label) && yesNoField(field));
  if (preYes && postYes) {
    let b = 0, c = 0, n = 0;
    preYes.values.forEach((value, index) => {
      const after = postYes.values[index];
      if (!value || !after) return;
      n++;
      const preIsYes = YES_RE.test(value) || value === yesNoField(preYes)?.yes;
      const postIsYes = YES_RE.test(after) || after === yesNoField(postYes)?.yes;
      if (preIsYes && !postIsYes) b++;
      if (!preIsYes && postIsYes) c++;
    });
    if (n >= 5) {
      const test = mcNemar(b, c);
      tests.push({ name: "mcnemar", p: test.p });
      const existing = sections.find(section => section.id === "4.5");
      const row = [preYes.label, "Yes", `${n} pairs`, `${b} yes→no; ${c} no→yes`, test.test, fmt(test.statistic), fmtP(test.p), `OR = ${fmt(test.or)}`];
      if (existing) existing.tables[0].rows.push(row);
      else sections.push({
        id: "4.5",
        title: "4.5 Categorical outcomes (chi-square, Fisher's exact, McNemar)",
        tables: [{ title: "Paired yes/no change", description: "McNemar test on matched responses.", headers: ["Variable", "Category", "Group A n (%)", "Group B n (%)", "Test", "Statistic", "p-value", "Effect size"], rows: [row] }],
        charts: [],
        reading: `Paired yes/no responses were tested with ${test.test} (statistic = ${fmt(test.statistic)}, p = ${fmtP(test.p)}). ${significant(test.p, 0.05) ? "The change is statistically significant." : "No significant paired change was found."}`,
      });
    }
  }

  // 4.6 correlations and regression
  const corrRows: string[][] = [];
  const numericForCorr = (brief
    ? selectedNumeric.filter(field => completeNumeric(field).length >= 8)
    : numeric.filter(field => completeNumeric(field).length >= 8)
  ).slice(0, 5);
  for (let i = 0; i < numericForCorr.length; i++) for (let j = i + 1; j < numericForCorr.length && corrRows.length < 6; j++) {
    const x: number[] = [], y: number[] = [];
    numericForCorr[i].values.forEach((value, index) => {
      const other = numericForCorr[j].values[index];
      if (value !== null && other !== null) { x.push(value); y.push(other); }
    });
    if (x.length < 8) continue;
    const normal = [jarqueBera(x), jarqueBera(y)].every(item => !Number.isFinite(item.p) || item.p >= 0.05);
    const result = normal ? pearson(x, y) : spearman(x, y);
    if (!result) continue;
    tests.push({ name: `corr ${numericForCorr[i].label}`, p: result.p });
    corrRows.push([numericForCorr[i].label, numericForCorr[j].label, String(result.n), fmt(result.r), fmtP(result.p), `${interpretR(result.r)}, ${result.r >= 0 ? "positive" : "negative"}`]);
  }

  let regressionTable: ReportTable | null = null;
  let regressionReading = "";
  const outcome = outcomes[0];
  if (outcome && completeNumeric(outcome).length >= 12) {
    const y: number[] = [];
    const indexMap: number[] = [];
    outcome.values.forEach((value, index) => { if (value !== null) { y.push(value); indexMap.push(index); } });
    const predictors: { name: string; reference: string; values: number[] }[] = [];
    if (grouping) {
      const groups = groupValues(outcome, grouping);
      if (groups.length >= 2) {
        const reference = groups[0].name;
        for (const group of groups.slice(1, 4)) {
          predictors.push({
            name: `${grouping.label}: ${group.name}`,
            reference,
            values: indexMap.map(index => grouping.values[index] === group.name ? 1 : 0),
          });
        }
      }
    }
    for (const field of (brief ? selectedNumeric : numeric).filter(item => item.key !== outcome.key).slice(0, 2)) {
      const values = indexMap.map(index => field.values[index]);
      if (values.every(value => value !== null)) predictors.push({ name: field.label, reference: "—", values: values as number[] });
    }
    const model = predictors.length ? linearRegression(y, predictors) : null;
    if (model) {
      const highVif = model.coefficients.some(coefficient => (coefficient.vif || 0) > 10);
      assumptions.push(["Linear regression", "No strong multicollinearity", "VIF below 10", highVif ? "Not met" : "Met", highVif ? "Interpret coefficients cautiously" : "Retained model"]);
      tests.push({ name: "linear regression", p: model.modelP });
      regressionTable = {
        title: "Linear regression",
        description: `Outcome = ${outcome.label}; n = ${model.n}; R² = ${fmt(model.r2)}; model p = ${fmtP(model.modelP)}.`,
        headers: ["Predictor", "Reference category", "B", "95% CI", "p-value"],
        rows: model.coefficients.filter(coefficient => coefficient.name !== "Intercept").map(coefficient => [coefficient.name, coefficient.reference, fmt(coefficient.estimate), ciText(coefficient.ciLow, coefficient.ciHigh), fmtP(coefficient.p)]),
      };
      const hit = model.coefficients.find(coefficient => coefficient.name !== "Intercept" && significant(coefficient.p, 0.05));
      regressionReading = hit
        ? `After adjusting for the other predictors, ${hit.name} was ${hit.estimate >= 0 ? "positively" : "negatively"} associated with ${outcome.label} (B = ${fmt(hit.estimate)}, 95% CI ${ciText(hit.ciLow, hit.ciHigh)}, p = ${fmtP(hit.p)}). This shows association, not cause, unless the design allows causal claims.`
        : `In the linear model for ${outcome.label} (R² = ${fmt(model.r2)}, model p = ${fmtP(model.modelP)}), no predictor was statistically significant after adjustment. This shows association, not cause.`;
    }
  }

  const binaryOutcome = (brief
    ? selectedCats.map(yesNoField).find(Boolean)
    : categories.map(yesNoField).find(Boolean));
  if (!regressionTable && binaryOutcome && grouping && grouping.key !== binaryOutcome.field.key) {
    const y: number[] = [];
    const idx: number[] = [];
    binaryOutcome.field.values.forEach((value, index) => {
      if (!value) return;
      y.push(value === binaryOutcome.yes || YES_RE.test(value) ? 1 : 0);
      idx.push(index);
    });
    const groups = [...new Set(idx.map(index => grouping.values[index]).filter((value): value is string => Boolean(value)))];
    if (y.length >= 15 && groups.length >= 2 && new Set(y).size === 2) {
      const predictors = groups.slice(1, 4).map(name => ({ name: `${grouping.label}: ${name}`, reference: groups[0], values: idx.map(index => grouping.values[index] === name ? 1 : 0) }));
      const model = logisticRegression(y, predictors);
      if (model) {
        tests.push({ name: "logistic regression", p: model.modelP });
        regressionTable = {
          title: "Logistic regression",
          description: `Outcome = ${binaryOutcome.field.label} (${binaryOutcome.yes}); n = ${model.n}; pseudo R² = ${fmt(model.pseudoR2)}; model p = ${fmtP(model.modelP)}.`,
          headers: ["Predictor", "Reference category", "OR", "95% CI", "p-value"],
          rows: model.coefficients.filter(coefficient => coefficient.name !== "Intercept").map(coefficient => [coefficient.name, coefficient.reference, fmt(coefficient.estimate), ciText(coefficient.ciLow, coefficient.ciHigh), fmtP(coefficient.p)]),
        };
        const hit = model.coefficients.find(coefficient => coefficient.name !== "Intercept" && significant(coefficient.p, 0.05));
        regressionReading = hit
          ? `After adjustment, ${hit.name} was associated with ${binaryOutcome.yes} on ${binaryOutcome.field.label} (OR = ${fmt(hit.estimate)}, 95% CI ${ciText(hit.ciLow, hit.ciHigh)}, p = ${fmtP(hit.p)}). This shows association, not cause.`
          : `The logistic model for ${binaryOutcome.field.label} did not find a statistically significant adjusted association. This shows association, not cause.`;
      }
    }
  }

  if (corrRows.length || regressionTable) {
    if (corrRows.length) {
      hypotheses.push({ id: `H${hypotheses.length + 1}`, question: `Is ${corrRows[0][0]} related to ${corrRows[0][1]}?`, h0: "There is no association.", h1: "There is an association." });
      hypothesisResults.push({ hypothesis: `H${hypotheses.length}: ${corrRows[0][0]} is related to ${corrRows[0][1]}`, result: `r = ${corrRows[0][3]}, p = ${corrRows[0][4]}`, decision: decision(corrRows[0][4] === "< 0.001" ? 0 : Number(corrRows[0][4]), 0.05) });
    }
    sections.push({
      id: "4.6",
      title: "4.6 Relationships and regression",
      tables: [
        ...(corrRows.length ? [{ title: "Correlations", description: "Pearson is used when both variables look roughly symmetric; otherwise Spearman.", headers: ["Variable 1", "Variable 2", "n", "r (Pearson or Spearman)", "p-value", "Strength"], rows: corrRows }] : []),
        ...(regressionTable ? [regressionTable] : []),
      ],
      charts: corrRows.length ? [{
        title: "Correlation coefficients",
        subtitle: "Absolute strength of association",
        type: "bar",
        metricLabel: "r",
        labels: corrRows.map(row => `${row[0]} × ${row[1]}`),
        values: corrRows.map(row => Number(row[3])),
        insight: corrRows[0] ? `${corrRows[0][0]} and ${corrRows[0][1]}: r = ${corrRows[0][3]}, p = ${corrRows[0][4]}.` : "",
      }] : [],
      reading: [corrRows.length ? `${corrRows[0][0]} and ${corrRows[0][1]} had r = ${corrRows[0][3]} (p = ${corrRows[0][4]}), a ${corrRows[0][5]} association.` : "", regressionReading].filter(Boolean).join(" "),
    });
  }

  // 4.7 DiD if intervention/comparison and pre/post exist
  const arm = categories.find(field => field.options.some(option => INTERVENTION_RE.test(option)) && field.options.some(option => COMPARISON_RE.test(option)));
  if (arm && pairs.length) {
    const pair = pairs[0];
    const intervention = arm.options.find(option => INTERVENTION_RE.test(option))!;
    const comparison = arm.options.find(option => COMPARISON_RE.test(option))!;
    const collect = (label: string) => {
      const pre: number[] = [], post: number[] = [];
      pair.pre.values.forEach((value, index) => {
        if (arm.values[index] !== label || value === null || pair.post.values[index] === null) return;
        pre.push(value); post.push(pair.post.values[index]!);
      });
      return { pre, post, change: mean(post) - mean(pre), n: pre.length };
    };
    const a = collect(intervention), b = collect(comparison);
    if (a.n >= 3 && b.n >= 3) {
      const diffsA = a.post.map((value, i) => value - a.pre[i]);
      const diffsB = b.post.map((value, i) => value - b.pre[i]);
      const test = independentTTest(diffsA, diffsB, true);
      if (test) {
        tests.push({ name: "did", p: test.p });
        const did = a.change - b.change;
        const reading = `The intervention group improved by ${fmt(a.change)} against ${fmt(b.change)} in the comparison group, a net difference of ${fmt(did)} points (p = ${fmtP(test.p)}). ${significant(test.p, 0.05) ? "The programme is associated with a significant net gain." : "The net gain is not statistically significant."}`;
        sections.push({
          id: "4.7",
          title: "4.7 Intervention vs comparison group (difference-in-differences)",
          tables: [
            { title: "Change by arm", description: pair.label, headers: ["Group", "n", "Pre mean", "Post mean", "Change"], rows: [
              ["Intervention", String(a.n), fmt(mean(a.pre)), fmt(mean(a.post)), fmt(a.change)],
              ["Comparison", String(b.n), fmt(mean(b.pre)), fmt(mean(b.post)), fmt(b.change)],
              ["Difference-in-differences", "", "", "", fmt(did)],
            ] },
            { title: "DiD estimate", description: "Welch comparison of individual change scores.", headers: ["Estimate", "95% CI", "p-value", "Effect size"], rows: [[fmt(test.diff), ciText(test.ciLow, test.ciHigh), fmtP(test.p), fmt(test.d)]] },
          ],
          charts: [{
            title: `${pair.label} by study arm`,
            subtitle: "Pre and post means",
            type: "groupedBar",
            metricLabel: pair.label,
            labels: ["Intervention", "Comparison"],
            values: [mean(a.post), mean(b.post)],
            series: [
              { name: "Pre", values: [mean(a.pre), mean(b.pre)] },
              { name: "Post", values: [mean(a.post), mean(b.post)] },
            ],
            insight: reading,
          }],
          reading,
        });
      }
    }
  }

  // 4.8 reliability
  let reliability: ReportTable | null = null;
  const formGroups = new Map<string, NumericField[]>();
  for (const field of numeric) {
    const list = formGroups.get(field.formTitle) || [];
    list.push(field);
    formGroups.set(field.formTitle, list);
  }
  const reliabilityRows: string[][] = [];
  for (const [formTitle, fields] of formGroups) {
    const items = fields.filter(field => dataset.forms.some(form => form.title === formTitle && form.fields.some(item => `${form.id}:${item.id}` === field.key && item.type === "rating")));
    if (items.length < 3) continue;
    const matrix: number[][] = items.map(() => []);
    rows.forEach((_, index) => {
      const values = items.map(item => item.values[index]);
      if (values.every(value => value !== null)) values.forEach((value, i) => matrix[i].push(value!));
    });
    const alpha = cronbachAlpha(matrix);
    if (alpha && Number.isFinite(alpha.alpha)) reliabilityRows.push([formTitle, String(alpha.k), fmt(alpha.alpha), interpretAlpha(alpha.alpha)]);
  }
  if (reliabilityRows.length) {
    reliability = { title: "4.8 Scale reliability", description: "Cronbach's alpha on rating items answered together.", headers: ["Scale", "Items", "Cronbach's alpha", "Interpretation"], rows: reliabilityRows };
    sections.push({ id: "4.8", title: "4.8 Scale reliability", tables: [reliability], charts: [], reading: `Scale reliability was ${reliabilityRows[0][3].toLowerCase()} (alpha = ${reliabilityRows[0][2]}).` });
  }

  if (!assumptions.length) assumptions.push(["—", "No formal test was eligible", "Insufficient paired, grouped or numeric data", "Not met", "Reported as exploratory; no p-value invented"]);
  if (!hypotheses.length) hypotheses.push({ id: "H1", question: `Are there differences or relationships in ${titleBase}?`, h0: "There is no difference or association in the analysed outcomes.", h1: "There is a difference or association in the analysed outcomes." });
  if (!hypothesisResults.length) hypothesisResults.push({ hypothesis: "H1: a valid inferential test could be run", result: "No eligible test", decision: "Fail to reject H0" });
  if (!mainRows.length) {
    const first = outcomes[0];
    const summary = first ? summarize(completeNumeric(first)) : null;
    mainRows.push([first?.label || "No numeric outcome", summary ? fmt(summary.mean) : "—", "—", "—", "No eligible test", "—", "—", "Not significant"]);
  }

  const alpha = bonferroniAlpha(Math.max(1, tests.length));
  const studyDesign = pairs.length && arm ? "Comparison group" : pairs.length ? "Pre/post" : "Cross-sectional";
  const groupText = grouping && outcomes[0] ? groupValues(outcomes[0], grouping).map(group => `${group.name} n = ${group.values.length}`).join("; ") : "Not recorded";
  const ratingNote = reliabilityRows[0] ? `${reliabilityRows[0][0]}, ${reliabilityRows[0][1]} items; Cronbach's alpha = ${reliabilityRows[0][2]} (${reliabilityRows[0][3]})` : "Not recorded";

  const designTable: ReportTable = {
    title: "Study design and sample",
    description: "Fields that were not collected on the form are marked Not recorded.",
    headers: ["Element", "Details"],
    rows: [
      ["Design", studyDesign === "Pre/post" ? "Pre/post (paired)" : studyDesign === "Comparison group" ? "Intervention vs comparison" : grouping && outcomes[0] ? (groupValues(outcomes[0], grouping).length > 2 ? "Several groups" : "Two independent groups") : "Cross-sectional"],
      ["Population", `Respondents to ${titleBase}`],
      ["Sampling", "Convenience from recorded form submissions"],
      ["Sample size", `${total} recorded, ${analysed} analysed. Power calculation: Not recorded.`],
      ["Groups", groupText || "Not recorded"],
      ["Matching of pre and post", pairs.length ? `${pairs.length} pre/post field pair(s) on the same response; unmatched rows excluded from paired tests` : "Not applicable"],
      ["Attrition", "Not recorded"],
      ["Tool and reliability", ratingNote],
      ["Outcome measures", outcomes.map(item => `${item.label}: numeric`).join("; ") || "No numeric outcome available"],
      ["Ethics and consent", "Not recorded"],
    ],
  };

  const missing = rows.reduce((sum, row) => sum + Object.values(row.answers).filter(value => value === undefined || value === "" || (Array.isArray(value) && !value.length)).length, 0);
  const cleaning = `${total} records recorded; ${analysed} recent responses analysed; ${missing} empty answers in the analysed set; missing data handled by complete-case analysis. Final analysed sample: ${analysed}.`;
  const significance = `p < 0.05 (two-sided)${tests.length > 1 ? `; Bonferroni-adjusted to ${fmt(alpha, 3)} for ${tests.length} comparisons` : ""}. Confidence intervals are 95%.`;

  const sigOutcomes = mainRows.filter(row => row[7] === "Significant").map(row => row[0]);
  const interpretation = sigOutcomes.length
    ? `${sigOutcomes.join(", ")} showed statistically significant results at the unadjusted 0.05 level. Other reported tests did not. Practical importance depends on the effect size, not the p-value alone.`
    : "None of the eligible tests reached statistical significance at the 0.05 level. That does not prove there is no difference; the sample may be too small to detect modest effects.";

  const report: InferentialReport = {
    details: {
      title: `${titleBase}: Inferential analysis`,
      programme: dataset.surveyName,
      organisation: "Not recorded",
      studyDesign,
      periodStart: period.start,
      periodEnd: period.end,
      preparedBy: "See Through analysis",
      preparedDate: generatedDate,
      software: "See Through in-app analysis",
    },
    executive: {
      question: brief?.objective?.trim() || `Do the analysed responses to ${titleBase} show differences, changes or relationships that are unlikely to be due to chance?`,
      designAndSample: `${analysed} responses analysed from ${dataset.forms.length} form(s), treated as ${studyDesign.toLowerCase()} data.`,
      mainResults: {
        title: "Main results",
        description: "Every eligible primary test is listed, including non-significant results.",
        headers: ["Outcome", "Before / Group A", "After / Group B", "Difference", "Test", "p-value", "Effect size", "Conclusion"],
        rows: mainRows,
      },
      plainWords: interpretation,
      recommendations: [
        sigOutcomes.length ? `Review the significant result for ${sigOutcomes[0]} together with its effect size before changing practice.` : "Do not treat non-significant results as proof of no difference; collect a larger sample if a decision depends on these outcomes.",
        "Use the Descriptive report for frequencies and the Qualitative report for open comments.",
      ],
    },
    background: {
      text: `${brief?.objective?.trim() ? `Objective: ${brief.objective.trim()} ` : ""}${dataset.surveyDescription || titleBase} This analysis tests whether observed differences or relationships in the recorded responses are likely to be real or due to chance.`,
      hypotheses,
    },
    design: {
      table: designTable,
      comparability: grouping ? `Groups were compared on ${grouping.label}. Baseline equivalence on other variables was not separately established.` : "No comparison groups were available, so baseline comparability was not assessed.",
    },
    preparation: {
      cleaning,
      significance,
      whichTest: WHICH_TEST,
      assumptions: { title: "Assumption checks", description: "Parametric tests were used only when the checks below were met or could not be run because n was small.", headers: ["Test", "Assumption", "How checked", "Result", "Action"], rows: assumptions },
      effectSizes: "Cohen's d (small 0.2, moderate 0.5, large 0.8) for mean differences; r (0.1, 0.3, 0.5) for correlations; Cramér's V or odds ratio for categories; η² (0.01, 0.06, 0.14) for ANOVA. A small p-value alone does not mean a result is important.",
    },
    results: { sampleProfile: profile, sections },
    interpretation: {
      summary: interpretation,
      hypotheses: hypothesisResults,
      statisticalVsPractical: "A statistically significant but small effect may not justify a change in practice. Always read the effect size with the p-value.",
      possibleExplanations: "Observed patterns may reflect the programme, self-selection into the form, small samples, or other factors not measured here. Association is not causation unless the design supports it.",
    },
    conclusions: hypotheses.map((hypothesis, index) => {
      const result = hypothesisResults[index];
      return result ? `${hypothesis.question} ${result.decision} (${result.result}).` : `${hypothesis.question} No eligible test was available.`;
    }),
    recommendations: [
      { recommendation: sigOutcomes.length ? `Investigate ${sigOutcomes[0]} with programme leads before acting.` : "Collect more responses before using these tests for a programme decision.", basedOn: sections[0] ? `Section ${sections[0].id}` : "Section 4.1", forWhom: "Programme team", priority: sigOutcomes.length ? "High" : "Medium", when: generatedDate },
      { recommendation: "Keep descriptive tables and open comments alongside this inferential report.", basedOn: "Section 3", forWhom: "Analyst", priority: "Medium", when: generatedDate },
    ],
    limitations: [
      ...limitations,
      analysed < 30 ? `The analysed sample of ${analysed} is small, so only large effects are likely to be detected.` : "Sample size may still be too small to detect small effects.",
      tests.length > 1 ? `Many tests were run (${tests.length}), which raises the chance of a false positive; Bonferroni-adjusted alpha is shown in Section 3.` : "Only a limited set of tests could be run from the available fields.",
      "Organisation, ethics approval, sampling frame and planned power were not recorded on the form.",
    ],
    annexes: [
      "Annex A. Questionnaire and scoring guide — see the form questions used in this analysis.",
      "Annex B. Full output tables from See Through in-app analysis — included in Section 4.",
      "Annex C. Assumption check outputs and charts — included in Section 3; histograms can be generated from the analysed numeric fields.",
      "Annex D. Syntax or script used, for reproducibility — See Through server-side analysis.",
      "Annex E. Sample size and power calculation — Not recorded.",
    ],
  };

  // Keep a histogram available when a primary outcome exists and no other chart used it.
  if (outcomes[0] && !sections.some(section => section.charts.length)) {
    const values = completeNumeric(outcomes[0]);
    const hist = histogram(values);
    if (hist.labels.length) {
      report.results.sampleProfile.charts.push({
        title: `${outcomes[0].label} distribution`,
        subtitle: "Histogram of analysed values",
        type: "bar",
        metricLabel: "Count",
        labels: hist.labels,
        values: hist.counts,
        insight: `${values.length} analysed values for ${outcomes[0].label}.`,
      });
    }
  }

  return report;
}

export function inferentialToReportData(report: InferentialReport): ReportData {
  const charts = [...report.results.sampleProfile.charts, ...report.results.sections.flatMap(section => section.charts)];
  const tables = [
    report.executive.mainResults,
    report.design.table,
    report.preparation.whichTest,
    report.preparation.assumptions,
    report.results.sampleProfile.table,
    ...report.results.sections.flatMap(section => section.tables),
  ];
  return {
    reportType: "inferential",
    reportTitle: report.details.title,
    subtitle: `${report.details.programme} · ${report.details.studyDesign} · ${report.details.periodStart} to ${report.details.periodEnd}`,
    executiveSummary: `${report.executive.question} ${report.executive.plainWords}`,
    kpis: [
      { label: "Analysed responses", value: report.executive.designAndSample.match(/\d+/)?.[0] || "—", delta: "", sentiment: "neutral", context: report.executive.designAndSample },
      { label: "Study design", value: report.details.studyDesign, delta: "", sentiment: "neutral", context: report.details.programme },
      { label: "Tests reported", value: String(report.results.sections.filter(section => section.id !== "4.8").length), delta: "", sentiment: "neutral", context: "Eligible inferential tests in Section 4" },
    ],
    charts,
    tables,
    keyFindings: report.interpretation.hypotheses.map(item => ({ title: item.hypothesis, sentiment: item.decision.includes("Reject") && !item.decision.includes("Fail") ? "positive" : "neutral", detail: item.result, evidence: item.decision })),
    recommendations: report.recommendations.map(item => ({ title: item.recommendation, priority: item.priority, owner: item.forWhom, action: item.basedOn, expectedImpact: item.when })),
    inferential: report,
  };
}

export interface InferentialNarrative {
  question: string;
  plainWords: string;
  background: string;
  hypotheses: { id: string; question: string; h0: string; h1: string }[];
  readings: { id: string; text: string }[];
  interpretation: string;
  statisticalVsPractical: string;
  possibleExplanations: string;
  conclusions: string[];
  recommendations: { recommendation: string; basedOn: string; forWhom: string; priority: string; when: string }[];
  limitations: string[];
  chartInsights: { title: string; insight: string }[];
  mainRecommendations: string[];
}

export function applyInferentialNarrative(report: InferentialReport, narrative: InferentialNarrative): InferentialReport {
  const next: InferentialReport = structuredClone(report);
  if (narrative.question) next.executive.question = narrative.question;
  if (narrative.plainWords) next.executive.plainWords = narrative.plainWords;
  if (narrative.mainRecommendations?.length) next.executive.recommendations = narrative.mainRecommendations.slice(0, 4);
  if (narrative.background) next.background.text = narrative.background;
  if (narrative.hypotheses?.length) {
    next.background.hypotheses = next.background.hypotheses.map((item, index) => ({ ...item, ...(narrative.hypotheses[index] || {}) , id: item.id }));
  }
  for (const reading of narrative.readings || []) {
    const section = next.results.sections.find(item => item.id === reading.id);
    if (section && reading.text) section.reading = reading.text;
  }
  if (narrative.interpretation) next.interpretation.summary = narrative.interpretation;
  if (narrative.statisticalVsPractical) next.interpretation.statisticalVsPractical = narrative.statisticalVsPractical;
  if (narrative.possibleExplanations) next.interpretation.possibleExplanations = narrative.possibleExplanations;
  if (narrative.conclusions?.length) next.conclusions = narrative.conclusions;
  if (narrative.recommendations?.length) next.recommendations = narrative.recommendations;
  if (narrative.limitations?.length) next.limitations = narrative.limitations;
  const charts = [...next.results.sampleProfile.charts, ...next.results.sections.flatMap(section => section.charts)];
  for (const insight of narrative.chartInsights || []) {
    const chart = charts.find(item => item.title === insight.title);
    if (chart && insight.insight) chart.insight = insight.insight;
  }
  return next;
}
