import { reportTypes } from "@/lib/types/reports";
import type { GeneralBlock, GeneralBrief, GeneralCalculationPlan, GeneralDescribeChart, GeneralPlannedAnalysis, GeneralReport, GeneralSection, ReportChart } from "@/lib/types";
import { readableName } from "@/lib/reports/display-names";
import { comparisonKeys } from "@/lib/reports/general-brief";
import { chartKindLabel, isDiscreteNumbers, resolvedDescribeChart } from "@/lib/reports/general-describe";
import { median, mean, sd } from "@/server/analytics/stats/descriptive";
import {
  POST_RE, TYPE_LABELS, categoryOrder, categoryValue, isNumericVariable, type GeneralDataset, type GeneralRow, type GeneralVariable,
} from "./dataset";
import { findPrePostPairs } from "./plan";
import {
  ALPHA, CAUTION_SIZE, PRIVACY_SIZE, alphaReading, anovaEffectLabel, anovaTemplate, chiSquareTemplate, cramerLabel,
  cronbachTemplate, dLabel, excessKurtosis, fisher2x2, fisherMonteCarlo, formatNumber, formatP, formatPercent,
  histogramBins, kruskalTemplate, mannWhitneyTemplate, meanInterval, pairedTemplate, pearsonTemplate, quartileInclusive,
  rankEffectLabel, shapeIsSkewed, signTest, skewness, spearmanTemplate, welchT, wilcoxonTemplate, wilson,
} from "./stats";

const CHART_CATEGORY_LIMIT = 15;

interface Context {
  variables: GeneralVariable[];
  rows: GeneralRow[];
  byKey: Map<string, GeneralVariable>;
  table: number;
  figure: number;
  quality: string[];
  brief?: GeneralBrief;
}

function usesChosenCharts(brief: GeneralBrief | undefined) {
  return Array.isArray(brief?.describeKeys);
}

function chosenChart(ctx: Context, variable: GeneralVariable): GeneralDescribeChart | null {
  if (!usesChosenCharts(ctx.brief)) return null;
  const values = variable.numbers.filter((value): value is number => value !== null);
  return resolvedDescribeChart(
    ctx.brief,
    variable.key,
    variable.type,
    variable.type === "continuous" && isDiscreteNumbers(values),
    variable.type === "categorical" ? variable.distinct : 0,
  );
}

function pct(count: number, base: number) {
  return base ? (100 * count) / base : NaN;
}

function ciPercent(low: number, high: number) {
  if (!Number.isFinite(low) || !Number.isFinite(high)) return "—";
  return `${(low * 100).toFixed(1)}–${(high * 100).toFixed(1)}%`;
}

function ciNumber(low: number, high: number) {
  if (!Number.isFinite(low) || !Number.isFinite(high)) return "—";
  return `${formatNumber(low)}–${formatNumber(high)}`;
}

function lastCategories(label: string) {
  return /^(other|not coded|uncoded)$/i.test(label.trim());
}

function sortCounts<T extends { label: string; count: number }>(items: T[]) {
  return [...items].sort((a, b) => {
    if (lastCategories(a.label) !== lastCategories(b.label)) return lastCategories(a.label) ? 1 : -1;
    return b.count - a.count || a.label.localeCompare(b.label);
  });
}

function chartSubset<T extends { label: string; count: number }>(items: T[]) {
  if (items.length <= CHART_CATEGORY_LIMIT) return { items, note: "" };
  const tail = items.filter(item => lastCategories(item.label));
  const head = items.filter(item => !lastCategories(item.label)).slice(0, CHART_CATEGORY_LIMIT - tail.length);
  return {
    items: [...head, ...tail],
    note: ` The chart shows the ${head.length} largest categories${tail.length ? " and the categories placed last" : ""}; the table lists all ${items.length} categories.`,
  };
}

function nextTable(ctx: Context) {
  ctx.table += 1;
  return ctx.table;
}

function nextFigure(ctx: Context) {
  ctx.figure += 1;
  return ctx.figure;
}

/** Total respondents used for N in table titles. */
function totalRespondents(ctx: Context) {
  return ctx.rows.length;
}

/** Variable name inside "participant ...", in lower case except for acronyms such as BMI. */
function participantName(label: string) {
  const readable = label.includes("_") ? readableName(label) : label;
  return readable.split(/\s+/).filter(Boolean).map(word => {
    const letters = word.replace(/[^A-Za-z]/g, "");
    if (letters.length > 1 && letters === letters.toUpperCase()) return word;
    return word.toLowerCase();
  }).join(" ");
}

function continuousTitleName(label: string) {
  return participantName(label);
}

function block(input: Partial<GeneralBlock> & Pick<GeneralBlock, "id" | "title" | "table" | "summary">): GeneralBlock {
  return {
    notes: [],
    extraSummaries: [],
    after: [],
    evidence: "",
    strength: 0,
    ...input,
  };
}

function finishEvidence(item: GeneralBlock) {
  item.evidence = [
    item.title,
    item.table.title,
    ...item.table.headers,
    ...item.table.rows.flat(),
    item.table.description,
    ...item.notes,
    item.summary,
    ...item.extraSummaries.map(entry => `${entry.label} ${entry.text}`),
    ...item.after,
    item.figure || "",
    item.chart?.title || "",
    item.chart?.subtitle || "",
    ...(item.chart?.labels || []),
    ...(item.extraCharts || []).flatMap(extra => [extra.figure || "", extra.chart.title, extra.chart.subtitle, ...extra.chart.labels]),
  ].join(" ");
  return item;
}

function countsFor(variable: GeneralVariable) {
  const counts = new Map<string, { label: string; count: number }>();
  let missing = 0;
  variable.text.forEach((_, index) => {
    const value = categoryValue(variable, index);
    if (value === null || value === undefined || value === "") { missing += 1; return; }
    const key = value.toLowerCase();
    const entry = counts.get(key) || { label: value, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  });
  return { items: [...counts.values()], missing };
}

function categoricalBlock(ctx: Context, variable: GeneralVariable): GeneralBlock {
  const { items } = countsFor(variable);
  const valid = items.reduce((sum, item) => sum + item.count, 0);
  const ordered = variable.type === "rating" || items.every(item => Number.isFinite(Number(item.label)))
    ? categoryOrder(variable, items.map(item => item.label)).map(label => items.find(item => item.label === label)!)
    : sortCounts(items);
  const rows = ordered.map(item => {
    const interval = wilson(item.count, valid);
    return [item.label, String(item.count), formatPercent(pct(item.count, valid)), ciPercent(interval.low, interval.high)];
  });
  rows.push(["Total answered", String(valid), valid ? "100%" : "—", "—"]);
  const number = nextTable(ctx);
  const top = sortCounts(ordered)[0];
  const tied = top ? sortCounts(ordered).filter(item => item.count === top.count && !lastCategories(item.label)) : [];
  const summary = !valid
    ? `${variable.label} has no answered values.`
    : top && tied.length > 1
      ? `${variable.label}: ${tied.map(item => item.label).join(" and ")} each accounted for ${top.count} of ${valid} responses (${formatPercent(pct(top.count, valid))}, 95% CI ${ciPercent(wilson(top.count, valid).low, wilson(top.count, valid).high)}).`
      : top
      ? `${variable.label}: the most common answer was ${top.label}, given by ${top.count} of ${valid} responses (${formatPercent(pct(top.count, valid))}, 95% CI ${ciPercent(wilson(top.count, valid).low, wilson(top.count, valid).high)}).`
      : `${variable.label} has no answered values.`;
  const shown = chartSubset(ordered.map(item => ({ ...item })));
  const figure = nextFigure(ctx);
  const chosen = chosenChart(ctx, variable);
  const chartType = chosen === "pie" || chosen === "generalbar" ? chosen : "hbar";
  const chartName = chartKindLabel(chartType);
  const chart: ReportChart = {
    title: `${variable.label}: percentage of valid answers`,
    subtitle: chartType === "pie" ? `${chartName}. Base: ${valid} valid answers.` : `${chartName}, sorted from highest to lowest. Base: ${valid} valid answers.`,
    type: chartType,
    metricLabel: "% of valid",
    labels: shown.items.map(item => item.label),
    values: shown.items.map(item => Number(pct(item.count, valid).toFixed(1))),
    insight: "",
  };
  if (chartType !== "pie" && (variable.type === "rating" || ordered.every(item => Number.isFinite(Number(item.label))))) {
    chart.labels = ordered.map(item => item.label);
    chart.values = ordered.map(item => Number(pct(item.count, valid).toFixed(1)));
    chart.subtitle = `${chartName} in scale order. Base: ${valid} valid answers.`;
  }
  return finishEvidence(block({
    id: `categorical:${variable.key}`,
    title: `Table ${number}. ${variable.label} distribution of participants (N = ${totalRespondents(ctx)})`,
    table: {
      title: `${variable.label} distribution of participants (N = ${totalRespondents(ctx)})`,
      description: "",
      headers: [variable.label, "Count", "% of valid", "95% CI"],
      rows,
    },
    summary,
    chart,
    figure: `Figure ${figure}. ${chartName} of ${variable.label} (% of ${valid} valid responses).${shown.note}`,
    strength: top && valid ? pct(top.count, valid) / 100 : 0,
  }));
}

function continuousValues(variable: GeneralVariable) {
  return variable.numbers.filter((value): value is number => value !== null);
}

function isDiscrete(values: number[]) {
  return isDiscreteNumbers(values);
}

function continuousRow(variable: GeneralVariable) {
  const values = continuousValues(variable);
  const n = values.length;
  const interval = meanInterval(values);
  return [
    variable.label,
    String(n),
    formatNumber(mean(values)),
    formatNumber(sd(values)),
    n ? formatNumber(Math.min(...values)) : "—",
    formatNumber(quartileInclusive(values, 0.25)),
    formatNumber(median(values)),
    formatNumber(quartileInclusive(values, 0.75)),
    n ? formatNumber(Math.max(...values)) : "—",
    ciNumber(interval.low, interval.high),
    formatNumber(skewness(values)),
    formatNumber(excessKurtosis(values)),
  ];
}

function continuousSummary(variable: GeneralVariable) {
  const values = continuousValues(variable);
  const n = values.length;
  const interval = meanInterval(values);
  const skew = skewness(values);
  const kurtosis = excessKurtosis(values);
  if (n < 2) return `${variable.label}: ${n} valid ${n === 1 ? "answer" : "answers"}, which is too few to describe the spread.`;
  return `${variable.label}: mean ${formatNumber(mean(values))} (SD ${formatNumber(sd(values))}, 95% CI ${ciNumber(interval.low, interval.high)}), median ${formatNumber(median(values))}, range ${formatNumber(Math.min(...values))} to ${formatNumber(Math.max(...values))}, based on ${n} valid answers. ${shapeIsSkewed(values) ? `The distribution is skewed or heavy-tailed (skewness ${formatNumber(skew)}, excess kurtosis ${formatNumber(kurtosis)}), so the median better represents the centre.` : `The distribution is roughly normal (skewness ${formatNumber(skew)}, excess kurtosis ${formatNumber(kurtosis)}).`}`;
}

function continuousChart(ctx: Context, variable: GeneralVariable): { chart: ReportChart; figure: string } | undefined {
  const values = continuousValues(variable);
  if (!values.length) return undefined;
  const figure = nextFigure(ctx);
  const discrete = isDiscrete(values);
  const chosen = chosenChart(ctx, variable);
  const chartType = chosen || (discrete ? "generalbar" : "histogram");
  if (chartType === "histogram" || (!discrete && chartType === "generalbar")) {
    const bins = histogramBins(values, 10);
    const columnBins = chartType === "generalbar";
    return {
      chart: {
        title: `${variable.label}: distribution`,
        subtitle: columnBins ? "Column chart of 10 equal bins from the minimum to the maximum" : "Histogram with 10 equal bins from the minimum to the maximum",
        type: columnBins ? "generalbar" : "histogram",
        metricLabel: "Count",
        labels: bins.labels,
        values: bins.counts,
        insight: "",
      },
      figure: columnBins
        ? `Figure ${figure}. Column chart of ${variable.label} with 10 bins.`
        : `Figure ${figure}. Histogram of ${variable.label} with 10 bins.`,
    };
  }
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  const ordered = [...counts.entries()].sort((a, b) => a[0] - b[0]);
  const horizontal = chartType === "hbar";
  return {
    chart: {
      title: `${variable.label}: distribution`,
      subtitle: horizontal ? "Horizontal bar chart with one bar for each value" : "Bar chart with one bar for each value",
      type: horizontal ? "hbar" : "generalbar",
      metricLabel: "Count",
      labels: ordered.map(([value]) => String(value)),
      values: ordered.map(([, count]) => count),
      insight: "",
    },
    figure: horizontal
      ? `Figure ${figure}. Horizontal bar chart of ${variable.label}, with one bar for each value.`
      : `Figure ${figure}. Bar chart of ${variable.label}, with one bar for each value.`,
  };
}

function continuousBlock(ctx: Context, variables: GeneralVariable[]): GeneralBlock {
  const number = nextTable(ctx);
  const names = variables.map(variable => continuousTitleName(variable.label));
  const nameText = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  const title = `Descriptive statistics for participant ${nameText} (N = ${totalRespondents(ctx)})`;
  const charts = variables.map(variable => continuousChart(ctx, variable)).filter((item): item is { chart: ReportChart; figure: string } => Boolean(item));
  const [first, ...rest] = charts;
  return finishEvidence(block({
    id: `continuous:${variables.map(variable => variable.key).join("|")}`,
    title: `Table ${number}. ${title}`,
    table: {
      title,
      description: "Standard deviation uses n − 1. Quartiles use the inclusive method. The 95% CI is for the mean.",
      headers: ["Column", "N", "Mean", "SD", "Min", "Q1", "Median", "Q3", "Max", "95% CI", "Skewness", "Excess kurtosis"],
      rows: variables.map(continuousRow),
    },
    summary: variables.map(continuousSummary).join(" "),
    chart: first?.chart,
    figure: first?.figure,
    extraCharts: rest.length ? rest : undefined,
    strength: 0.2,
  }));
}

function multiOptions(variable: GeneralVariable) {
  const counts = new Map<string, { label: string; count: number }>();
  for (const option of variable.options) counts.set(option.toLowerCase(), { label: option, count: 0 });
  let base = 0;
  for (const selected of variable.selections) {
    if (!selected.length) continue;
    base += 1;
    const seen = new Set<string>();
    for (const option of selected) {
      const match = variable.options.find(known => option.toLowerCase().includes(known.toLowerCase()) && known.trim()) ;
      const label = match && variable.options.length ? match : option;
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = counts.get(key) || { label, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return { items: sortCounts([...counts.values()]), base };
}

function multiselectBlock(ctx: Context, variable: GeneralVariable): GeneralBlock {
  const { items, base } = multiOptions(variable);
  const number = nextTable(ctx);
  const top = items[0];
  const summary = base && top
    ? `${variable.label}: ${top.label} was chosen by ${top.count} of ${base} respondents (${formatPercent(pct(top.count, base))}). Respondents could choose several options, so percentages can add to more than 100%.`
    : `${variable.label}: no respondent chose an option.`;
  const shown = chartSubset(items);
  const figure = nextFigure(ctx);
  const chartType = chosenChart(ctx, variable) === "generalbar" ? "generalbar" : "hbar";
  const chartName = chartKindLabel(chartType);
  return finishEvidence(block({
    id: `multiselect:${variable.key}`,
    title: `Table ${number}. ${variable.label}`,
    table: {
      title: variable.label,
      description: `Percentages use respondents as the base (${base} respondents with any answer) and can add to more than 100%.`,
      headers: ["Option", "Count", "% of respondents"],
      rows: [...items.map(item => [item.label, String(item.count), formatPercent(pct(item.count, base))]), ["Respondents who answered (base)", String(base), base ? "100%" : "—"]],
    },
    summary,
    chart: {
      title: `${variable.label}: percentage of respondents`,
      subtitle: `${chartName}. Base: ${base} respondents who answered`,
      type: chartType,
      metricLabel: "% of respondents",
      labels: shown.items.map(item => item.label),
      values: shown.items.map(item => Number((Number.isFinite(pct(item.count, base)) ? pct(item.count, base) : 0).toFixed(1))),
      insight: "",
    },
    figure: `Figure ${figure}. ${chartName} of ${variable.label}, sorted from highest to lowest.${shown.note}`,
    strength: top && base ? (pct(top.count, base) / 100) * 0.8 : 0,
  }));
}

function agreementBlocks(ctx: Context, items: GeneralVariable[], reliability: boolean): GeneralBlock[] {
  const number = nextTable(ctx);
  const rows = items.map(item => {
    const values = item.numbers.filter((value): value is number => value !== null && Number.isInteger(value) && value >= 1 && value <= 5);
    const n = values.length;
    const share = (points: number[]) => formatPercent(pct(values.filter(value => points.includes(value)).length, n));
    return [
      item.label,
      String(n),
      ...[1, 2, 3, 4, 5].map(point => share([point])),
      share([4, 5]),
      formatNumber(mean(values)),
      formatNumber(sd(values)),
      formatNumber(median(values)),
    ];
  });
  const favourable = items.map(item => {
    const values = item.numbers.filter((value): value is number => value !== null && value >= 1 && value <= 5);
    return { label: item.label, value: pct(values.filter(value => value >= 4).length, values.length), n: values.length };
  }).filter(item => item.n > 0);
  const best = [...favourable].sort((a, b) => b.value - a.value)[0];
  const worst = [...favourable].sort((a, b) => a.value - b.value)[0];
  const notes: string[] = [];
  let alphaText = "";
  if (reliability && items.length >= 2) {
    const matrix: number[][] = items.map(() => []);
    let complete = 0;
    ctx.rows.forEach((_, index) => {
      if (!items.every(item => item.formId === ctx.rows[index].formId)) return;
      const values = items.map(item => item.numbers[index]);
      if (values.every(value => value !== null && Number.isInteger(value) && value >= 1 && value <= 5)) {
        complete += 1;
        values.forEach((value, i) => matrix[i].push(value as number));
      }
    });
    const alpha = cronbachTemplate(matrix);
    if (alpha && Number.isFinite(alpha.alpha)) {
      alphaText = `Scale reliability: Cronbach’s alpha = ${formatNumber(alpha.alpha)} (${alphaReading(alpha.alpha)}), based on ${alpha.n} respondents who answered every item.${alpha.alpha < 0 ? " A negative value means some items move in opposite directions; an item worded in the reverse direction, which would need recoding as 6 − x, can cause this." : ""}`;
    } else {
      alphaText = `Scale reliability: Cronbach’s alpha could not be calculated because ${complete} respondents answered every item; at least 3 are needed, and the total score must vary.`;
    }
    notes.push(alphaText);
  } else if (items.length === 1) {
    notes.push("Scale reliability: Cronbach’s alpha needs 2 or more items, so it is not calculated for this single rating item.");
  }
  const summary = best
    ? items.length > 1 && worst && worst.label !== best.label
      ? `Favourable answers (4 and 5) were highest for ${best.label} (${formatPercent(best.value)}) and lowest for ${worst.label} (${formatPercent(worst.value)}).`
      : `${best.label}: ${formatPercent(best.value)} of ${best.n} answers were favourable (4 and 5).`
    : "No rating answers from 1 to 5 were recorded.";
  const perItemCharts = usesChosenCharts(ctx.brief);
  const itemCharts = perItemCharts ? items.map(item => ratingItemChart(ctx, item)) : [];
  const figure = perItemCharts ? 0 : nextFigure(ctx);
  const result = finishEvidence(block({
    id: `agreement:${items.map(item => item.key).join("|")}`,
    title: `Table ${number}. Level of agreement by item`,
    table: {
      title: "Level of agreement by item",
      description: "Percentages are of respondents who answered the item. Favourable means a rating of 4 or 5.",
      headers: ["Item", "N", "1", "2", "3", "4", "5", "Favourable", "Mean", "SD", "Median"],
      rows,
    },
    notes,
    summary,
    chart: perItemCharts ? itemCharts[0]?.chart : {
      title: "Level of agreement by item",
      subtitle: "100% stacked horizontal bar, one bar per item",
      type: "stackedbar",
      metricLabel: "% of answers",
      labels: items.map(item => item.label),
      values: [],
      series: [1, 2, 3, 4, 5].map(point => ({
        name: String(point),
        values: items.map(item => {
          const values = item.numbers.filter((value): value is number => value !== null && value >= 1 && value <= 5);
          const value = pct(values.filter(answer => answer === point).length, values.length);
          return Number((Number.isFinite(value) ? value : 0).toFixed(1));
        }),
      })),
      insight: "",
    },
    figure: perItemCharts ? itemCharts[0]?.figure : `Figure ${figure}. 100% stacked horizontal bar of agreement, one bar per item.`,
    extraCharts: perItemCharts && itemCharts.length > 1 ? itemCharts.slice(1) : undefined,
    strength: best ? 0.45 + Math.abs(best.value - 50) / 200 : 0,
  }));
  return [result];
}

function ratingItemChart(ctx: Context, item: GeneralVariable): { chart: ReportChart; figure: string } {
  const values = item.numbers.filter((value): value is number => value !== null && Number.isInteger(value) && value >= 1 && value <= 5);
  const labels = ["1", "2", "3", "4", "5"];
  const counts = labels.map(label => values.filter(value => String(value) === label).length);
  const chartType = chosenChart(ctx, item) === "generalbar" ? "generalbar" : "hbar";
  const chartName = chartKindLabel(chartType);
  const figure = nextFigure(ctx);
  return {
    chart: {
      title: `${item.label}: percentage of answers`,
      subtitle: `${chartName} in scale order. Base: ${values.length} answers.`,
      type: chartType,
      metricLabel: "% of answers",
      labels,
      values: counts.map(count => Number((Number.isFinite(pct(count, values.length)) ? pct(count, values.length) : 0).toFixed(1))),
      insight: "",
    },
    figure: `Figure ${figure}. ${chartName} of ${item.label}, in scale order.`,
  };
}

function groupsOf(outcome: GeneralVariable, group: GeneralVariable) {
  const buckets = new Map<string, { name: string; values: number[] }>();
  outcome.numbers.forEach((value, index) => {
    const label = categoryValue(group, index);
    if (value === null || label === null || label === undefined || label === "" || outcome.formId !== group.formId) return;
    if (ctxRowMismatch(outcome, group, index)) return;
    const key = label.toLowerCase();
    const entry = buckets.get(key) || { name: label, values: [] };
    entry.values.push(value);
    buckets.set(key, entry);
  });
  const labels = categoryOrder(group, [...buckets.values()].map(item => item.name));
  return labels.map(label => [...buckets.values()].find(item => item.name === label)!).filter(Boolean);
}

function ctxRowMismatch(_outcome: GeneralVariable, _group: GeneralVariable, _index: number) {
  return false;
}

function compareBlock(ctx: Context, outcome: GeneralVariable, group: GeneralVariable): GeneralBlock {
  const groups = groupsOf(outcome, group);
  const number = nextTable(ctx);
  const rows = groups.map(item => {
    const interval = meanInterval(item.values);
    return [item.name, String(item.values.length), formatNumber(mean(item.values)), formatNumber(sd(item.values)), formatNumber(median(item.values)), ciNumber(interval.low, interval.high)];
  });
  const all = outcome.numbers.filter((value): value is number => value !== null);
  const notes: string[] = [];
  const usable = groups.filter(item => item.values.length >= 1);
  const smallest = groups.length ? Math.min(...groups.map(item => item.values.length)) : 0;
  const skewed = shapeIsSkewed(all);
  let summary = "";
  let nonParametricSummary = "";
  let strength = 0;
  const extraSummaries: { label: string; text: string }[] = [];

  if (usable.length < 2) {
    notes.push("Need at least 2 groups with data, so no comparison test was calculated.");
    summary = `${outcome.label} by ${group.label}: fewer than 2 groups have at least 2 answers, so the groups could not be compared.`;
  } else if (usable.length === 2) {
    const [a, b] = usable;
    const welchResult = welchT(a.values, b.values);
    const welch = welchResult && Number.isFinite(welchResult.p) && Number.isFinite(welchResult.t) ? welchResult : null;
    const mw = mannWhitneyTemplate(a.values, b.values);
    if (!welch) notes.push(a.values.length < 2 || b.values.length < 2
      ? "Test: the Welch t-test needs at least 2 answers in each group, so it was not calculated."
      : "Test: the Welch t-test could not be calculated because the answers within the groups do not vary.");
    if (welch) notes.push(`Test: Welch t-test, t = ${formatNumber(welch.t)}, df = ${welch.df}, p ${formatP(welch.p)}, effect size d = ${formatNumber(welch.d)} (${dLabel(welch.d)}). Difference in means ${formatNumber(welch.diff)} (95% CI ${ciNumber(welch.ciLow, welch.ciHigh)}).`);
    if (mw) notes.push(`Non-parametric test: Mann-Whitney U, U = ${formatNumber(mw.u, 1)}, z = ${formatNumber(mw.z)}, p ${formatP(mw.p)}, effect size r = ${formatNumber(mw.r)} (${rankEffectLabel(mw.r)}); median ${a.name} = ${formatNumber(mw.median1)}, ${b.name} = ${formatNumber(mw.median2)}.`);
    const ordinal = outcome.type === "rating";
    const preferNonParametric = skewed || ordinal || smallest < CAUTION_SIZE || (welch && mw && (welch.p < ALPHA) !== (mw.p < ALPHA));
    const reasons: string[] = [];
    if (skewed) reasons.push("skewed or heavy-tailed data");
    if (ordinal) reasons.push("the outcome is an ordinal rating scale");
    if (smallest < CAUTION_SIZE) reasons.push(`small groups (smallest group has ${smallest})`);
    if (welch && mw && (welch.p < ALPHA) !== (mw.p < ALPHA)) reasons.push("the two tests fall on different sides of 0.05");
    const agree = welch && mw ? (welch.p < ALPHA) === (mw.p < ALPHA) : false;
    notes.push(`Primary analysis: ${preferNonParametric ? "non-parametric" : "parametric"}, because ${reasons.length ? reasons.join(" and ") : "the data are roughly normal, groups are not small, and both tests agree"}.`);
    notes.push(welch && mw
      ? `${agree ? "Both tests agree on statistical significance" : "The tests differ in statistical significance"}.`
      : "Agreement check: not available, because only one of the two tests could be calculated.");
    const reportedP = preferNonParametric ? mw?.p : welch?.p;
    const significant = Number.isFinite(reportedP) && (reportedP as number) < ALPHA;
    const higher = mean(a.values) >= mean(b.values) ? a : b;
    const lower = higher === a ? b : a;
    summary = `${outcome.label} by ${group.label}: mean ${formatNumber(mean(a.values))} for ${a.name} (n = ${a.values.length}) and ${formatNumber(mean(b.values))} for ${b.name} (n = ${b.values.length}). ${preferNonParametric ? `Mann-Whitney U test p ${formatP(mw?.p ?? NaN)}` : `Welch t-test p ${formatP(welch?.p ?? NaN)}`}; the difference is ${significant ? "statistically significant" : "not statistically significant"} at the 0.05 level. ${higher.name} has the higher mean.`;
    nonParametricSummary = mw ? `Mann-Whitney U = ${formatNumber(mw.u, 1)}, p ${formatP(mw.p)}: the distributions of ${outcome.label} for ${a.name} and ${b.name} ${mw.p < ALPHA ? "differ" : "do not differ"} significantly. Median ${a.name} = ${formatNumber(mw.median1)}; median ${b.name} = ${formatNumber(mw.median2)}. ${lower.name} has the lower mean.` : "";
    strength = significant ? 0.9 : 0.35;
  } else {
    const anova = anovaTemplate(usable);
    const kw = kruskalTemplate(usable);
    if (!anova || !Number.isFinite(anova.p)) notes.push("Test: one-way ANOVA could not be calculated for these groups.");
    if (anova && Number.isFinite(anova.p)) notes.push(`Test: one-way ANOVA, F = ${formatNumber(anova.f)}, df = ${anova.df1}, ${anova.df2}, p ${formatP(anova.p)}, effect size eta squared = ${formatNumber(anova.eta2)} (${anovaEffectLabel(anova.eta2)}).`);
    if (kw) notes.push(`Non-parametric test: Kruskal-Wallis, H = ${formatNumber(kw.h)}, df = ${kw.df}, p ${formatP(kw.p)}, effect size epsilon squared = ${formatNumber(kw.epsilon2)} (${anovaEffectLabel(kw.epsilon2)}); medians ${usable.map(item => `${item.name} = ${formatNumber(median(item.values))}`).join(", ")}.`);
    const anovaAvailable = Boolean(anova && Number.isFinite(anova.p));
    const agree = anovaAvailable && kw ? (anova!.p < ALPHA) === (kw.p < ALPHA) : false;
    const ordinal = outcome.type === "rating";
    const preferNonParametric = skewed || ordinal || smallest < CAUTION_SIZE || !agree;
    const reasons: string[] = [];
    if (skewed) reasons.push("skewed or heavy-tailed data");
    if (ordinal) reasons.push("the outcome is an ordinal rating scale");
    if (smallest < CAUTION_SIZE) reasons.push(`small groups (smallest group has ${smallest})`);
    if (!agree && anovaAvailable) reasons.push("the two tests fall on different sides of 0.05");
    if (!anovaAvailable) reasons.push("one-way ANOVA could not be calculated");
    notes.push(`Primary analysis: ${preferNonParametric ? "non-parametric" : "parametric"}, because ${reasons.length ? reasons.join(" and ") : "the data are roughly normal, groups are not small, and both tests agree"}.`);
    notes.push(anovaAvailable && kw
      ? `${agree ? "Both tests agree on statistical significance" : "The tests differ in statistical significance"}.`
      : "Agreement check: not available, because only one of the two tests could be calculated.");
    const reportedP = preferNonParametric ? kw?.p : anova?.p;
    const significant = Number.isFinite(reportedP) && (reportedP as number) < ALPHA;
    const sorted = [...usable].sort((a, b) => mean(b.values) - mean(a.values));
    summary = `${outcome.label} by ${group.label}: across ${usable.length} groups, means range from ${formatNumber(mean(sorted[sorted.length - 1].values))} (${sorted[sorted.length - 1].name}) to ${formatNumber(mean(sorted[0].values))} (${sorted[0].name}). ${preferNonParametric ? `Kruskal-Wallis p ${formatP(kw?.p ?? NaN)}` : `One-way ANOVA p ${formatP(anova?.p ?? NaN)}`}; the differences between groups are ${significant ? "statistically significant" : "not statistically significant"} at the 0.05 level.`;
    nonParametricSummary = kw ? `Kruskal-Wallis H = ${formatNumber(kw.h)}, df = ${kw.df}, p ${formatP(kw.p)}: ${outcome.label} ${kw.p < ALPHA ? "differs" : "does not differ"} significantly across the ${usable.length} groups of ${group.label}.` : "";
    strength = significant ? 0.9 : 0.35;
  }
  if (nonParametricSummary) extraSummaries.push({ label: "Summary (non-parametric):", text: nonParametricSummary });
  const small = groups.filter(item => item.values.length < CAUTION_SIZE);
  if (small.length) notes.push(`Groups under ${CAUTION_SIZE} respondents should be read with caution: ${small.map(item => `${item.name} (n = ${item.values.length})`).join(", ")}.`);

  const figure = nextFigure(ctx);
  return finishEvidence(block({
    id: `compare:${outcome.key}:${group.key}`,
    title: `Table ${number}. Comparison of ${participantName(outcome.label)} by ${participantName(group.label)} (N = ${totalRespondents(ctx)})`,
    table: {
      title: `Comparison of ${participantName(outcome.label)} by ${participantName(group.label)} (N = ${totalRespondents(ctx)})`,
      description: "Each group shows the number of answers, mean, standard deviation, median and 95% confidence interval of the mean.",
      headers: ["Group", "N", "Mean", "SD", "Median", "95% CI"],
      rows,
    },
    notes,
    summary,
    extraSummaries,
    chart: {
      title: `${outcome.label} by ${group.label}: group means`,
      subtitle: "Column chart of group means with 95% confidence intervals",
      type: "generalbar",
      metricLabel: `Mean ${outcome.label}`,
      labels: groups.map(item => item.name),
      values: groups.map(item => Number((Number.isFinite(mean(item.values)) ? mean(item.values) : 0).toFixed(2))),
      errors: groups.map(item => {
        const interval = meanInterval(item.values);
        return Number.isFinite(interval.high) ? Number((interval.high - mean(item.values)).toFixed(3)) : 0;
      }),
      insight: "",
    },
    figure: `Figure ${figure}. Column chart of group means for ${outcome.label} by ${group.label}, with 95% confidence intervals.`,
    strength,
  }));
}

function crosstabBlock(ctx: Context, rowVariable: GeneralVariable, columnVariable: GeneralVariable): GeneralBlock {
  if (rowVariable.type === "multiselect" || columnVariable.type === "multiselect") return multiCrosstab(ctx, rowVariable, columnVariable);
  const rowCounts = countsFor(rowVariable).items.map(item => item.label);
  const colCounts = countsFor(columnVariable).items.map(item => item.label);
  const rowLabels = categoryOrder(rowVariable, rowCounts);
  const colLabels = categoryOrder(columnVariable, colCounts);
  const table = rowLabels.map(() => colLabels.map(() => 0));
  let n = 0;
  rowVariable.text.forEach((_, index) => {
    const row = categoryValue(rowVariable, index);
    const col = categoryValue(columnVariable, index);
    if (!row || !col) return;
    const i = rowLabels.findIndex(label => label.toLowerCase() === row.toLowerCase());
    const j = colLabels.findIndex(label => label.toLowerCase() === col.toLowerCase());
    if (i < 0 || j < 0) return;
    table[i][j] += 1;
    n += 1;
  });
  const number = nextTable(ctx);
  const columnTotals = colLabels.map((_, j) => table.reduce((sum, row) => sum + row[j], 0));
  const rows = rowLabels.map((label, i) => {
    const total = table[i].reduce((sum, value) => sum + value, 0);
    return [label, ...table[i].map((value, j) => `${value} (row ${formatPercent(pct(value, total))}, column ${formatPercent(pct(value, columnTotals[j]))})`), String(total)];
  });
  rows.push(["Total", ...columnTotals.map((value, j) => `${value} (row ${formatPercent(pct(value, n))}, column ${formatPercent(pct(value, columnTotals[j]))})`), String(n)]);
  const test = rowLabels.length >= 2 && colLabels.length >= 2 ? chiSquareTemplate(table) : null;
  const notes: string[] = [];
  const extraSummaries: { label: string; text: string }[] = [];
  let summary = "";
  let strength = 0.3;
  if (!test) {
    notes.push("Need at least 2 categories in each variable with data, so the chi-square test was not calculated.");
    summary = `${rowVariable.label} by ${columnVariable.label}: there were too few categories with answers to test an association.`;
  } else {
    notes.push(`Test: chi-square = ${formatNumber(test.chi)}, df = ${test.df}, p ${formatP(test.p)}, Cramér’s V = ${formatNumber(test.v)} (${cramerLabel(test.v)}).`);
    let fisherP: number | null = null;
    if (rowLabels.length === 2 && colLabels.length === 2) {
      const fisher = fisher2x2(table);
      if (fisher) {
        fisherP = fisher.p;
        const odds = Number.isFinite(fisher.oddsRatio) ? formatNumber(fisher.oddsRatio) : "not defined";
        notes.push(`Fisher’s exact test (2 x 2 table): p ${formatP(fisher.p)}, odds ratio ${odds}.`);
        extraSummaries.push({ label: "Summary (Fisher):", text: `Fisher’s exact test gives p ${formatP(fisher.p)}${test.minExpected < 5 ? ", and is preferred because an expected count is under 5" : ""}. The association is ${fisher.p < ALPHA ? "statistically significant" : "not statistically significant"}.` });
      }
    } else if (test.minExpected < 5) {
      const fisher = fisherMonteCarlo(table);
      if (fisher) {
        fisherP = fisher.p;
        notes.push(`Fisher’s exact test (Monte Carlo, ${fisher.iterations.toLocaleString("en-US")} samples, because an expected count is under 5): p ${formatP(fisher.p)}.`);
      }
    }
    if (test.minExpected < 5) notes.push(`An expected count is under 5 (smallest expected count ${formatNumber(test.minExpected)}), so the chi-square test may be unreliable; use Fisher’s exact test.`);
    const useFisher = fisherP !== null && test.minExpected < 5;
    const p = useFisher ? fisherP as number : test.p;
    const significant = p < ALPHA;
    summary = `${rowVariable.label} by ${columnVariable.label}: chi-square = ${formatNumber(test.chi)}, df = ${test.df}, p ${formatP(test.p)}, Cramér’s V = ${formatNumber(test.v)} (${cramerLabel(test.v)}), based on ${n} respondents who answered both. The association is ${significant ? "statistically significant" : "not statistically significant"} at the 0.05 level${useFisher ? `, using Fisher’s exact test (p ${formatP(p)}) because an expected count is under 5` : ""}.`;
    strength = significant ? 0.85 + Math.min(0.1, test.v / 10) : 0.3;
  }
  const figure = nextFigure(ctx);
  return finishEvidence(block({
    id: `crosstab:${rowVariable.key}:${columnVariable.key}`,
    title: `Table ${number}. ${rowVariable.label} by ${columnVariable.label}`,
    table: {
      title: `${rowVariable.label} by ${columnVariable.label}`,
      description: "Cells show the count, the row percentage and the column percentage. Only respondents who answered both variables are included.",
      headers: [rowVariable.label, ...colLabels, "Total"],
      rows,
    },
    notes,
    summary,
    extraSummaries,
    chart: {
      title: `${rowVariable.label} by ${columnVariable.label}: row percentages`,
      subtitle: "100% stacked horizontal bar of row percentages",
      type: "stackedbar",
      metricLabel: "Row %",
      labels: rowLabels,
      values: [],
      series: colLabels.map((label, j) => ({
        name: label,
        values: rowLabels.map((_, i) => {
          const total = table[i].reduce((sum, value) => sum + value, 0);
          return Number((Number.isFinite(pct(table[i][j], total)) ? pct(table[i][j], total) : 0).toFixed(1));
        }),
      })),
      insight: "",
    },
    figure: `Figure ${figure}. 100% stacked horizontal bar of row percentages for ${rowVariable.label} by ${columnVariable.label}.`,
    strength,
  }));
}

function multiCrosstab(ctx: Context, first: GeneralVariable, second: GeneralVariable): GeneralBlock {
  const multi = first.type === "multiselect" ? first : second;
  const group = multi === first ? second : first;
  const options = multiOptions(multi).items.map(item => item.label);
  const groupLabels = categoryOrder(group, countsFor(group).items.map(item => item.label));
  const bases = groupLabels.map(() => 0);
  const counts = options.map(() => groupLabels.map(() => 0));
  multi.selections.forEach((selected, index) => {
    const label = categoryValue(group, index);
    if (!selected.length || !label) return;
    const j = groupLabels.findIndex(item => item.toLowerCase() === label.toLowerCase());
    if (j < 0) return;
    bases[j] += 1;
    for (const option of options) {
      if (selected.some(value => value.toLowerCase() === option.toLowerCase() || value.toLowerCase().includes(option.toLowerCase()))) {
        counts[options.indexOf(option)][j] += 1;
      }
    }
  });
  const number = nextTable(ctx);
  const rows = options.map((option, i) => [option, ...groupLabels.map((_, j) => `${counts[i][j]} (${formatPercent(pct(counts[i][j], bases[j]))})`)]);
  rows.push(["Respondents in group (base)", ...bases.map(String)]);
  let best = { option: "", group: "", value: -1 };
  options.forEach((option, i) => groupLabels.forEach((label, j) => {
    const value = pct(counts[i][j], bases[j]);
    if (Number.isFinite(value) && value > best.value) best = { option, group: label, value };
  }));
  const figure = nextFigure(ctx);
  return finishEvidence(block({
    id: `crosstab:${first.key}:${second.key}`,
    title: `Table ${number}. ${multi.label} by ${group.label}`,
    table: {
      title: `${multi.label} by ${group.label}`,
      description: "Each cell shows how many respondents in the group chose the option, and that count as a percentage of the group. Respondents could choose several options.",
      headers: ["Option", ...groupLabels.map(label => `${label} n (% of group)`)],
      rows,
    },
    notes: ["Multi-select answers can include several options, so the chi-square test for single-choice categories is not applied to this table. Differences between groups are descriptive."],
    summary: best.value >= 0
      ? `${multi.label} by ${group.label}: the highest share was ${best.option} among ${best.group} (${formatPercent(best.value)} of that group). Differences between groups are descriptive.`
      : `${multi.label} by ${group.label}: no answers were available to compare.`,
    chart: {
      title: `${multi.label} by ${group.label}`,
      subtitle: "Percentage of each group choosing each option",
      type: "groupedhbar",
      metricLabel: "% of group",
      labels: options,
      values: [],
      series: groupLabels.map((label, j) => ({ name: label, values: options.map((_, i) => Number((Number.isFinite(pct(counts[i][j], bases[j])) ? pct(counts[i][j], bases[j]) : 0).toFixed(1))) })),
      insight: "",
    },
    figure: `Figure ${figure}. Clustered horizontal bar chart of the share of each group choosing each option. Compare shares, not counts, when group sizes differ.`,
    strength: 0.3,
  }));
}

function pairedBlock(ctx: Context, before: GeneralVariable, after: GeneralVariable): GeneralBlock {
  const pre: number[] = [];
  const post: number[] = [];
  before.numbers.forEach((value, index) => {
    const other = after.numbers[index];
    if (value !== null && other !== null) { pre.push(value); post.push(other); }
  });
  const number = nextTable(ctx);
  const paired = pairedTemplate(pre, post);
  const wilcoxon = wilcoxonTemplate(pre, post);
  const notes = ["Change is in points. % change is the change divided by the before mean. Only respondents with both values are used."];
  const extraSummaries: { label: string; text: string }[] = [];
  let summary = `${before.label} and ${after.label}: fewer than 2 respondents answered both, so the change could not be tested.`;
  let strength = 0.2;
  const rows: string[][] = [];
  if (paired) {
    rows.push([
      `${before.label} to ${after.label}`,
      String(paired.n),
      `${formatNumber(paired.beforeMean)} (${formatNumber(paired.beforeSd)})`,
      `${formatNumber(paired.afterMean)} (${formatNumber(paired.afterSd)})`,
      `${formatNumber(paired.change)} (${ciNumber(paired.ciLow, paired.ciHigh)})`,
      formatPercent(paired.percentChange),
      formatNumber(paired.t),
      String(paired.df),
      formatP(paired.p).replace("= ", ""),
      formatNumber(paired.d),
    ]);
    const differencesSkewed = shapeIsSkewed(paired.diff);
    if (wilcoxon) {
      const sign = signTest(wilcoxon.increased, wilcoxon.decreased);
      notes.push(`Non-parametric test for the same pair: Wilcoxon signed-rank W = ${formatNumber(Math.min(wilcoxon.wPlus, wilcoxon.wMinus), 1)}, z = ${formatNumber(wilcoxon.z)}, p ${formatP(wilcoxon.p)}, r = ${formatNumber(wilcoxon.r)}; increased for ${wilcoxon.increased} of ${wilcoxon.n} respondents with a change, median change ${formatNumber(wilcoxon.medianChange)}; sign test p ${formatP(sign)}.`);
      const agree = Number.isFinite(wilcoxon.p) && (paired.p < ALPHA) === (wilcoxon.p < ALPHA);
      const ordinal = before.type === "rating" || after.type === "rating";
      const preferNonParametric = differencesSkewed || ordinal || paired.n < CAUTION_SIZE || !agree;
      notes.push(`${agree ? "Both tests agree on statistical significance" : "The tests differ in statistical significance"}. Primary analysis: ${preferNonParametric ? "non-parametric" : "parametric"}, because ${preferNonParametric ? [differencesSkewed ? "the changes are skewed or heavy-tailed" : "", ordinal ? "the measures are ordinal rating scales" : "", paired.n < CAUTION_SIZE ? `there are ${paired.n} matched respondents` : "", !agree ? "the two tests fall on different sides of 0.05" : ""].filter(Boolean).join(" and ") : "the changes are roughly normal, the matched sample is not small, and both tests agree"}.`);
      extraSummaries.push({ label: "Summary (Wilcoxon):", text: `Wilcoxon signed-rank p ${formatP(wilcoxon.p)}: ${after.label} increased for ${wilcoxon.increased} and decreased for ${wilcoxon.decreased} of ${wilcoxon.n} respondents with a change. The change is ${Number.isFinite(wilcoxon.p) && wilcoxon.p < ALPHA ? "statistically significant" : "not statistically significant"}.` });
      const p = preferNonParametric && Number.isFinite(wilcoxon.p) ? wilcoxon.p : paired.p;
      const significant = Number.isFinite(p) && p < ALPHA;
      summary = `${before.label} to ${after.label}: among ${paired.n} matched respondents, the mean changed from ${formatNumber(paired.beforeMean)} to ${formatNumber(paired.afterMean)}, a change of ${formatNumber(paired.change)} (${formatPercent(paired.percentChange)}). ${preferNonParametric ? `Wilcoxon signed-rank p ${formatP(wilcoxon.p)}` : `Paired t-test p ${formatP(paired.p)}`}; the change is ${significant ? "statistically significant" : "not statistically significant"} at the 0.05 level.`;
      strength = significant ? 0.92 : 0.35;
    }
  } else {
    rows.push([`${before.label} to ${after.label}`, String(pre.length), "—", "—", "—", "—", "—", "—", "—", "—"]);
  }
  const beforeInterval = meanInterval(pre);
  const afterInterval = meanInterval(post);
  const figure = nextFigure(ctx);
  return finishEvidence(block({
    id: `paired:${before.key}:${after.key}`,
    title: `Table ${number}. Before and after, matched respondents only: ${before.label} and ${after.label}`,
    table: {
      title: "Before and after, matched respondents only",
      description: `${before.label} is the before measure and ${after.label} is the after measure.`,
      headers: ["Measure", "Matched n", "Before mean (SD)", "After mean (SD)", "Change (95% CI)", "% change", "t", "df", "p", "d"],
      rows,
    },
    notes,
    summary,
    extraSummaries,
    chart: pre.length ? {
      title: `${before.label} and ${after.label}: before and after means`,
      subtitle: "Means with 95% confidence intervals, matched respondents",
      type: "generalbar",
      metricLabel: "Mean",
      labels: ["Before", "After"],
      values: [],
      series: [{ name: "Mean", values: [Number(mean(pre).toFixed(2)), Number(mean(post).toFixed(2))], errors: [Number.isFinite(beforeInterval.high) ? Number((beforeInterval.high - mean(pre)).toFixed(3)) : 0, Number.isFinite(afterInterval.high) ? Number((afterInterval.high - mean(post)).toFixed(3)) : 0] }],
      insight: "",
    } : undefined,
    figure: pre.length ? `Figure ${figure}. Clustered column chart of before and after means for ${before.label} and ${after.label}.` : undefined,
    strength,
  }));
}

function correlationBlock(ctx: Context, variables: GeneralVariable[]): GeneralBlock {
  const number = nextTable(ctx);
  const pair = (a: GeneralVariable, b: GeneralVariable) => {
    const x: number[] = [];
    const y: number[] = [];
    a.numbers.forEach((value, index) => {
      const other = b.numbers[index];
      if (value !== null && other !== null) { x.push(value); y.push(other); }
    });
    return { x, y, pearson: pearsonTemplate(x, y), spearman: spearmanTemplate(x, y) };
  };
  const rows = variables.map(row => [
    row.label,
    ...variables.map(column => {
      if (row.key === column.key) return "1";
      const result = pair(row, column);
      return result.pearson && Number.isFinite(result.pearson.r) ? `${formatNumber(result.pearson.r)} (p ${formatP(result.pearson.p)}, n = ${result.pearson.n})` : "—";
    }),
  ]);
  const spearmanRows = variables.map(row => [
    row.label,
    ...variables.map(column => {
      if (row.key === column.key) return "1";
      const result = pair(row, column);
      return result.spearman && Number.isFinite(result.spearman.rho) ? `${formatNumber(result.spearman.rho)} (p ${formatP(result.spearman.p)}, n = ${result.spearman.n})` : "—";
    }),
  ]);
  let strongest: { a: GeneralVariable; b: GeneralVariable; r: number; p: number; rho: number; rhoP: number; n: number } | null = null;
  for (let i = 0; i < variables.length; i++) {
    for (let j = i + 1; j < variables.length; j++) {
      const result = pair(variables[i], variables[j]);
      if (!result.pearson || !Number.isFinite(result.pearson.r)) continue;
      if (!strongest || Math.abs(result.pearson.r) > Math.abs(strongest.r)) {
        strongest = { a: variables[i], b: variables[j], r: result.pearson.r, p: result.pearson.p, rho: result.spearman?.rho ?? NaN, rhoP: result.spearman?.p ?? NaN, n: result.pearson.n };
      }
    }
  }
  const skewed = variables.some(variable => shapeIsSkewed(variable.numbers.filter((value): value is number => value !== null)) || variable.type === "rating");
  const summary = strongest
    ? `The strongest Pearson correlation was between ${strongest.a.label} and ${strongest.b.label}: r = ${formatNumber(strongest.r)}, p ${formatP(strongest.p)}, n = ${strongest.n}. The association is ${strongest.p < ALPHA ? "statistically significant" : "not statistically significant"} at the 0.05 level.`
    : "There were too few paired answers to calculate a correlation.";
  const spearmanSummary = strongest
    ? `Spearman rho for ${strongest.a.label} and ${strongest.b.label} = ${formatNumber(strongest.rho)}, p ${formatP(strongest.rhoP)}. ${skewed ? "Report Spearman rho instead of Pearson r because the data are skewed, ordinal, or contain outliers." : "The data are roughly normal, so Pearson r suits; Spearman rho is shown alongside it."}`
    : "Spearman rho could not be calculated.";
  const figure = nextFigure(ctx);
  const matrix = variables.map(row => variables.map(column => {
    if (row.key === column.key) return 1;
    const result = pair(row, column).pearson;
    return result && Number.isFinite(result.r) ? Number(result.r.toFixed(3)) : 0;
  }));
  const result = finishEvidence(block({
    id: `correlation:${variables.map(variable => variable.key).join("|")}`,
    title: `Table ${number}. Correlation matrix (Pearson r)`,
    table: {
      title: "Correlation matrix (Pearson r)",
      description: "Each cell shows Pearson r, its p-value and the number of respondents with both values.",
      headers: ["", ...variables.map(variable => variable.label)],
      rows,
    },
    notes: [],
    summary,
    extraSummaries: [{ label: "Summary (Spearman):", text: spearmanSummary }],
    chart: {
      title: "Correlation heat map (Pearson r)",
      subtitle: "Shaded from -1 to +1",
      type: "heatmap",
      metricLabel: "r",
      labels: variables.map(variable => variable.label),
      values: [],
      series: variables.map((variable, i) => ({ name: variable.label, values: matrix[i] })),
      insight: "",
    },
    figure: `Figure ${figure}. Heat map of r, shaded from -1 to +1.`,
    strength: strongest ? (strongest.p < ALPHA ? 0.8 : 0.3) : 0,
    after: [],
  }));
  const spearmanNumber = nextTable(ctx);
  result.extraTables = [{
    title: `Table ${spearmanNumber}. Correlation matrix (Spearman rho)`,
    description: "Each cell shows Spearman rho, its p-value and the number of respondents with both values. Ranks use averaged ties.",
    headers: ["", ...variables.map(variable => variable.label)],
    rows: spearmanRows,
  }];
  result.evidence += ` ${result.extraTables[0].title} ${spearmanRows.flat().join(" ")}`;
  return result;
}

const STOPWORDS = new Set(("a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves really very much lot get got like one also it's i'm don't didn't can't us thing things make made way well still even").split(/\s+/));

export function automaticThemes(variable: GeneralVariable) {
  const documents = variable.text.filter((value): value is string => Boolean(value));
  const frequency = new Map<string, number>();
  for (const document of documents) {
    const words = document.toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [];
    for (const word of new Set(words)) {
      if (STOPWORDS.has(word)) continue;
      frequency.set(word, (frequency.get(word) || 0) + 1);
    }
  }
  return [...frequency.entries()]
    .filter(([, count]) => count >= 2 || documents.length < 4)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([word]) => ({ name: word.charAt(0).toUpperCase() + word.slice(1), keywords: [word] }));
}

function themeMatches(text: string, keywords: string[]) {
  const lower = text.toLowerCase();
  return keywords.some(keyword => keyword && lower.includes(keyword.toLowerCase()));
}

function assignThemes(variable: GeneralVariable, themes: { name: string; keywords: string[] }[]) {
  return variable.text.map(text => {
    if (!text) return null;
    return themes.filter(theme => themeMatches(text, theme.keywords)).map(theme => theme.name);
  });
}

function themesBlock(ctx: Context, variable: GeneralVariable, themes: { name: string; keywords: string[] }[]): GeneralBlock {
  const assigned = assignThemes(variable, themes);
  const base = assigned.filter(item => item !== null).length;
  const counts = sortCounts(themes.map(theme => ({ label: theme.name, count: assigned.filter(item => item?.includes(theme.name)).length })));
  const coded = assigned.filter(item => item && item.length > 0).length;
  const notCoded = base - coded;
  const number = nextTable(ctx);
  const rows = counts.map(item => [item.label, String(item.count), formatPercent(pct(item.count, base))]);
  rows.push(["Not coded", String(notCoded), formatPercent(pct(notCoded, base))]);
  const top = counts[0];
  const figure = nextFigure(ctx);
  const chartItems = [...counts, { label: "Not coded", count: notCoded }];
  const chartType = chosenChart(ctx, variable) === "generalbar" ? "generalbar" : "hbar";
  const chartName = chartKindLabel(chartType);
  return finishEvidence(block({
    id: `themes:${variable.key}`,
    title: `Table ${number}. Themes in answers to ${variable.label}`,
    table: {
      title: `Themes in answers to ${variable.label}`,
      description: `Base: ${base} non-blank answers. One answer can carry several themes, so percentages can add to more than 100%.`,
      headers: ["Theme", "Count", "% of answers"],
      rows,
    },
    summary: base && top
      ? `${variable.label}: ${top.label} was the most frequent theme, mentioned in ${top.count} of ${base} answers (${formatPercent(pct(top.count, base))}). ${coded} ${coded === 1 ? "answer" : "answers"} had at least one theme and ${notCoded} ${notCoded === 1 ? "was" : "were"} not coded.`
      : `${variable.label}: there were no open-text answers to group into themes.`,
    chart: {
      title: `Themes in answers to ${variable.label}`,
      subtitle: `${chartName}. Percentage of ${base} answers`,
      type: chartType,
      metricLabel: "% of answers",
      labels: chartItems.map(item => item.label),
      values: chartItems.map(item => Number((Number.isFinite(pct(item.count, base)) ? pct(item.count, base) : 0).toFixed(1))),
      insight: "",
    },
    figure: `Figure ${figure}. ${chartName} of themes in ${variable.label}, sorted from highest to lowest, with Not coded last.`,
    strength: top && base ? 0.4 + pct(top.count, base) / 300 : 0,
  }));
}

function themesByGroupBlock(ctx: Context, variable: GeneralVariable, group: GeneralVariable, themes: { name: string; keywords: string[] }[]): GeneralBlock {
  const assigned = assignThemes(variable, themes);
  const labels = categoryOrder(group, countsFor(group).items.map(item => item.label));
  const bases = labels.map(() => 0);
  const counts = themes.map(() => labels.map(() => 0));
  assigned.forEach((item, index) => {
    if (item === null) return;
    const label = categoryValue(group, index);
    const j = labels.findIndex(value => value.toLowerCase() === (label || "").toLowerCase());
    if (j < 0) return;
    bases[j] += 1;
    themes.forEach((theme, i) => { if (item.includes(theme.name)) counts[i][j] += 1; });
  });
  const hidden = labels.map((_, j) => bases[j] > 0 && bases[j] < PRIVACY_SIZE);
  const number = nextTable(ctx);
  const rows = themes.map((theme, i) => [theme.name, ...labels.map((_, j) => hidden[j] ? "Hidden" : formatPercent(pct(counts[i][j], bases[j])))]);
  rows.push(["Answers in group (base)", ...bases.map(String)]);
  const visible = labels.map((label, j) => ({ label, j })).filter(item => !hidden[item.j] && bases[item.j] > 0);
  let gapText = "";
  if (visible.length >= 2 && themes.length) {
    let best = { theme: "", high: "", low: "", gap: -1, highValue: 0, lowValue: 0 };
    themes.forEach((theme, i) => {
      const shares = visible.map(item => ({ label: item.label, value: pct(counts[i][item.j], bases[item.j]) }));
      const high = [...shares].sort((a, b) => b.value - a.value)[0];
      const low = [...shares].sort((a, b) => a.value - b.value)[0];
      if (high.value - low.value > best.gap) best = { theme: theme.name, high: high.label, low: low.label, gap: high.value - low.value, highValue: high.value, lowValue: low.value };
    });
    gapText = `The largest gap was for ${best.theme}: ${formatPercent(best.highValue)} of answers in ${best.high} and ${formatPercent(best.lowValue)} in ${best.low}.`;
  } else {
    gapText = "Fewer than two groups can be shown, so group shares are not compared.";
  }
  const hiddenCount = hidden.filter(Boolean).length;
  const figure = visible.length ? nextFigure(ctx) : 0;
  return finishEvidence(block({
    id: `themes_by_group:${variable.key}:${group.key}`,
    title: `Table ${number}. Share of each group’s answers that mention each theme: ${variable.label} by ${group.label}`,
    table: {
      title: `Themes in ${variable.label} by ${group.label}`,
      description: "Cells show the share of each group’s non-blank answers that mention the theme.",
      headers: ["Theme", ...labels],
      rows,
    },
    notes: hiddenCount ? [`Groups with fewer than ${PRIVACY_SIZE} respondents are hidden to protect privacy: ${labels.filter((_, j) => hidden[j]).join(", ")}.`] : [],
    summary: `${variable.label} by ${group.label}: ${gapText}${hiddenCount ? ` ${hiddenCount} ${hiddenCount === 1 ? "group was" : "groups were"} hidden to protect privacy.` : ""} Differences between groups are descriptive.`,
    chart: visible.length ? {
      title: `Themes in ${variable.label} by ${group.label}`,
      subtitle: "Share of each group’s answers mentioning each theme",
      type: "groupedhbar",
      metricLabel: "% of answers",
      labels: themes.map(theme => theme.name),
      values: [],
      series: visible.map(item => ({ name: item.label, values: themes.map((_, i) => Number((Number.isFinite(pct(counts[i][item.j], bases[item.j])) ? pct(counts[i][item.j], bases[item.j]) : 0).toFixed(1))) })),
      insight: "",
    } : undefined,
    figure: visible.length ? `Figure ${figure}. Clustered horizontal bar chart of shares by group. Compare shares, not counts, when group sizes differ.` : undefined,
    strength: 0.3,
  }));
}

function section(number: string, title: string, blocks: GeneralBlock[], intro: string[] = [], outro: string[] = []): GeneralSection | null {
  if (!blocks.length && !intro.length && !outro.length) return null;
  return { id: number, number, title, intro, blocks, outro };
}

export function dataQuality(variables: GeneralVariable[], rows: GeneralRow[]) {
  const lines: string[] = [];
  const ids = variables.filter(variable => variable.type === "id" && /(^|[_\s-])id($|[_\s-])|\bid$/i.test(variable.label));
  let duplicates = 0;
  for (const id of ids) {
    const seen = new Map<string, number>();
    for (const value of id.text) if (value) seen.set(value.toLowerCase(), (seen.get(value.toLowerCase()) || 0) + 1);
    duplicates += [...seen.values()].filter(count => count > 1).reduce((sum, count) => sum + count - 1, 0);
  }
  const analysed = variables.filter(variable => ["categorical", "continuous", "rating", "multiselect", "opentext"].includes(variable.type));
  let missing = 0;
  let cells = 0;
  for (const variable of analysed) {
    const scope = rows.filter(row => row.formId === variable.formId).length;
    const answered = variable.text.filter(value => value !== null).length;
    missing += Math.max(0, scope - answered);
    cells += scope;
  }
  const outOfRange = variables.filter(variable => variable.type === "rating" || variable.fieldType === "rating")
    .reduce((sum, variable) => sum + variable.numbers.filter(value => value !== null && (value < 1 || value > 5 || !Number.isInteger(value))).length, 0);
  lines.push(ids.length ? `Duplicate IDs: ${duplicates}.` : "Duplicate IDs: no ID column was identified.");
  lines.push(`Missing answers: ${missing} of ${cells} answers across ${analysed.length} analysed ${analysed.length === 1 ? "variable" : "variables"}${cells ? ` (${formatPercent(pct(missing, cells))})` : ""}.`);
  if (variables.some(v => v.type === "rating" || v.fieldType === "rating")) lines.push(`Values outside the allowed range: ${outOfRange} rating ${outOfRange === 1 ? "answer" : "answers"} outside 1 to 5.`);
  return { lines, missing, cells, duplicates, outOfRange };
}

export function analyzeGeneral(
  dataset: GeneralDataset,
  variables: GeneralVariable[],
  rows: GeneralRow[],
  plan: GeneralCalculationPlan,
): Omit<GeneralReport, "narrativeSource"> & { fallback: Record<string, string> } {
  const coverage = dataset.totalRecorded && dataset.totalRecorded > rows.length
    ? `The analysis includes the latest ${rows.length} of ${dataset.totalRecorded} recorded responses.`
    : `The analysis includes all ${rows.length} eligible responses.`;
  const ctx: Context = { variables, rows, byKey: new Map(variables.map(variable => [variable.key, variable])), table: 0, figure: 0, quality: [], brief: dataset.brief };
  const get = (key: string) => ctx.byKey.get(key);
  const ofType = (type: GeneralPlannedAnalysis["type"]) => plan.analyses.filter(item => item.type === type);

  const profile: GeneralBlock[] = [];
  for (const item of ofType("categorical")) {
    const variable = get(item.variables[0]);
    if (variable) profile.push(categoricalBlock(ctx, variable));
  }
  const continuousVariables = ofType("continuous")
    .map(item => get(item.variables[0]))
    .filter((variable): variable is GeneralVariable => Boolean(variable));
  const continuousKeys = new Set(continuousVariables.map(variable => variable.key));
  const partner = new Map<string, GeneralVariable>();
  for (const pair of findPrePostPairs(variables)) {
    if (pair.pre.type !== "continuous" || pair.post.type !== "continuous") continue;
    if (!continuousKeys.has(pair.pre.key) || !continuousKeys.has(pair.post.key)) continue;
    partner.set(pair.pre.key, pair.post);
    partner.set(pair.post.key, pair.pre);
  }
  const combined = new Set<string>();
  for (const variable of continuousVariables) {
    if (combined.has(variable.key)) continue;
    const other = partner.get(variable.key);
    if (other && !combined.has(other.key)) {
      const ordered = POST_RE.test(variable.label) && !POST_RE.test(other.label) ? [other, variable] : [variable, other];
      profile.push(continuousBlock(ctx, ordered));
      combined.add(variable.key);
      combined.add(other.key);
    } else {
      profile.push(continuousBlock(ctx, [variable]));
      combined.add(variable.key);
    }
  }

  const multi = ofType("multiselect").flatMap(item => {
    const variable = get(item.variables[0]);
    return variable ? [multiselectBlock(ctx, variable)] : [];
  });

  const agreement: GeneralBlock[] = [];
  const reliabilityKeys = new Set(ofType("reliability").flatMap(item => item.variables));
  for (const item of ofType("agreement")) {
    const items = item.variables.map(get).filter((variable): variable is GeneralVariable => Boolean(variable));
    if (items.length) agreement.push(...agreementBlocks(ctx, items, items.some(variable => reliabilityKeys.has(variable.key)) && items.length >= 2));
  }

  const comparisons: GeneralBlock[] = [];
  for (const item of [...ofType("compare"), ...ofType("crosstab")]) {
    const a = get(item.variables[0]);
    const b = get(item.variables[1]);
    if (!a || !b) continue;
    comparisons.push(item.type === "compare" ? compareBlock(ctx, a, b) : crosstabBlock(ctx, a, b));
  }

  const paired = ofType("paired").flatMap(item => {
    const a = get(item.variables[0]);
    const b = get(item.variables[1]);
    return a && b ? [pairedBlock(ctx, a, b)] : [];
  });

  const correlations = ofType("correlation").flatMap(item => {
    const items = item.variables.map(get).filter((variable): variable is GeneralVariable => variable !== undefined && isNumericVariable(variable));
    return items.length >= 2 ? [correlationBlock(ctx, items)] : [];
  });

  const themeBlocks: GeneralBlock[] = [];
  const themeDefinitions = new Map<string, { name: string; keywords: string[] }[]>();
  for (const item of ofType("themes")) {
    const variable = get(item.variables[0]);
    if (!variable) continue;
    const themes = item.themes?.length ? item.themes : automaticThemes(variable);
    themeDefinitions.set(variable.key, themes);
    if (themes.length) themeBlocks.push(themesBlock(ctx, variable, themes));
  }
  for (const item of ofType("themes_by_group")) {
    const variable = get(item.variables[0]);
    const group = get(item.variables[1]);
    if (!variable || !group) continue;
    const themes = themeDefinitions.get(variable.key) || (item.themes?.length ? item.themes : automaticThemes(variable));
    if (themes.length) themeBlocks.push(themesByGroupBlock(ctx, variable, group, themes));
  }

  const quality = dataQuality(variables, rows);
  const dates = rows.map(row => row.submittedAt).filter(Boolean).sort();
  const allBlocks = [...profile, ...multi, ...agreement, ...comparisons, ...paired, ...correlations, ...themeBlocks];
  const analytical = [...paired, ...comparisons, ...correlations];
  const strongest = [...(analytical.length ? analytical : allBlocks)].sort((a, b) => b.strength - a.strength).slice(0, 3);

  const selectedLabels = comparisonKeys(dataset.brief)
    .map(key => ctx.byKey.get(key)?.label)
    .filter((label): label is string => Boolean(label));

  const sections = [
    section("3", "3. Respondent profile", profile),
    section("4", "4. Multiple-response questions", multi),
    section("5", "5. Agreement scales", agreement),
    section("6", "6. Group comparisons", comparisons),
    section("7", "7. Change over time (paired data)", paired),
    section("8", "8. Relationships between continuous variables", correlations),
    section("9", "9. Open-text answers (qualitative analysis)", themeBlocks, themeBlocks.length ? [
      "Open-ended answers were grouped into themes and counted. Method: themes and keywords were proposed automatically from recurring words in the answers, and each answer was tagged when any keyword appeared in its text; capitals were ignored. This keyword coding is a first pass: read at least 30 answers first, write the themes, then tag, and have a second person check a sample. One answer can carry several themes, so percentages can add to more than 100%.",
    ] : []),
    section("11", "11. Data quality and limitations", [], [
      coverage,
    ], [
      ...quality.lines,

      `Groups under ${CAUTION_SIZE} respondents should be read with caution.`,
      ...(themeBlocks.length ? [`Theme breakdowns omit groups of fewer than ${PRIVACY_SIZE} participants to protect privacy.`] : []),
      "Results reflect only the respondents in scope.",
      "This report describes differences and associations, not causes.",
    ]),
  ].filter((item): item is GeneralSection => Boolean(item));

  // Preserve stable section IDs for narrative validation while numbering visible sections consecutively.
  sections.forEach((item, index) => {
    item.title = item.title.replace(/^\d+\./, `${index + 3}.`);
  });

  const appendixRows = variables.map(variable => [variable.label, variable.fieldType ? variable.fieldType.charAt(0).toUpperCase() + variable.fieldType.slice(1) : "", TYPE_LABELS[variable.type]]);

  const findings = strongest.map(item => item.summary);
  const conclusions = analytical.length
    ? strongest.map(item => {
      const result = item.summary.match(/The (?:association|difference|change) is .*$/)?.[0];
      return result ? `${item.table.title} — ${result}` : item.summary;
    })
    : findings.slice(0, 1);
  const recommendations = [
    ...(paired.length ? ["Track the same participants at the next assessment and compare their changes with the matched results reported here."] : []),
    ...(comparisons.length ? ["Compare the observed group differences with a threshold for practical importance before changing programme delivery."] : []),
    ...(correlations.length ? ["Check whether the observed relationships persist in an independent sample before using them for prediction."] : []),
    ...(quality.missing ? ["Check which questions participants skipped most often and test their wording before the next round."] : []),
    ...(!analytical.length && profile.length ? ["Compare the participant profile with the intended population to identify groups that may need additional outreach."] : []),
  ];

  const periodStart = dates[0]?.slice(0, 10) || "Not recorded";
  const periodEnd = dates[dates.length - 1]?.slice(0, 10) || "Not recorded";
  const purpose = [
    selectedLabels.length ? `The analysis examines ${selectedLabels.join(", ")} among survey participants.` : "The analysis describes the distribution of responses among survey participants.",
    !dates.length ? "Collection dates were unavailable." : periodStart === periodEnd ? `Responses were collected on ${periodStart}.` : `Responses were collected from ${periodStart} to ${periodEnd}.`,
    "The number of people invited was not recorded, so the response rate cannot be calculated.",
  ].filter(Boolean).join(" ");

  const fallback: Record<string, string> = {};
  for (const item of allBlocks) {
    fallback[item.id] = item.summary;
    item.extraSummaries.forEach((entry, index) => { fallback[`${item.id}#${index}`] = entry.text; });
  }

  return {
    details: {
      title: reportTypes.general,
      surveyName: "Survey Findings",
      preparedBy: "See Through",
      preparedDate: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
      respondents: rows.length,
      filter: coverage,
      periodStart,
      periodEnd,
    },
    brief: dataset.brief || { outcomeKeys: [], compareWithKeys: [] },
    plan,
    executive: {
      respondents: `The analysis includes ${rows.length} ${rows.length === 1 ? "respondent" : "respondents"}.`,
      findings,
      dataQuality: quality.lines.filter(line => !line.startsWith("Duplicate IDs: no")).join(" "),
    },
    background: {
      purpose,
      methods: [
        ofType("categorical").length ? "Percentages use valid responses to each question. The tables give 95% Wilson confidence intervals for proportions." : "",
        continuousVariables.length ? "Means and standard deviations describe the centre and spread of numeric responses." : "",
        paired.length ? "Changes are calculated only for participants with observations at both time points." : "",
        comparisons.length || paired.length || correlations.length ? "The significance threshold was 0.05. Associations alone cannot establish causation." : "",
      ].filter(Boolean).join(" "),
    },
    sections,
    conclusions: conclusions.length ? conclusions : ["There were not enough answered questions to draw conclusions."],
    recommendations,
    appendix: {
      title: "Questionnaire and variable list",
      description: "Question text, field type and the variable type used in this report.",
      headers: ["Question", "Field type", "Variable type"],
      rows: appendixRows,
    },
    fallback,
  };
}
