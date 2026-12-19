import type { ReportTable } from "@/lib/types";
import {
  fmt, fmtP, interpretR, jarqueBera, linearRegression, logisticRegression, pearson, spearman,
} from "@/server/analytics/stats";
import type { InferentialContext } from "../context";
import { completeNumeric, groupValues, yesNoField } from "../dataset";
import { YES_RE, ciText, decision, significant } from "../format";

export function appendCorrelationSection(ctx: InferentialContext) {
  // 4.6 correlations and regression
  const selectedCats = [...ctx.selectedOutcomeCategories, ...ctx.selectedCompareCategories].filter((field, index, list) => list.findIndex(item => item.key === field.key) === index);
  const corrRows: string[][] = [];
  const numericForCorr = (ctx.brief
    ? ctx.selectedNumeric.filter(field => completeNumeric(field).length >= 8)
    : ctx.numeric.filter(field => completeNumeric(field).length >= 8)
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
    ctx.tests.push({ name: `corr ${numericForCorr[i].label}`, p: result.p });
    corrRows.push([numericForCorr[i].label, numericForCorr[j].label, String(result.n), fmt(result.r), fmtP(result.p), `${interpretR(result.r)}, ${result.r >= 0 ? "positive" : "negative"}`]);
  }

  let regressionTable: ReportTable | null = null;
  let regressionReading = "";
  const outcome = ctx.outcomes[0];
  if (outcome && completeNumeric(outcome).length >= 12) {
    const y: number[] = [];
    const indexMap: number[] = [];
    outcome.values.forEach((value, index) => { if (value !== null) { y.push(value); indexMap.push(index); } });
    const predictors: { name: string; reference: string; values: number[] }[] = [];
    if (ctx.grouping) {
      const grouping = ctx.grouping;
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
    for (const field of (ctx.brief ? ctx.selectedNumeric : ctx.numeric).filter(item => item.key !== outcome.key).slice(0, 2)) {
      const values = indexMap.map(index => field.values[index]);
      if (values.every(value => value !== null)) predictors.push({ name: field.label, reference: "—", values: values as number[] });
    }
    const model = predictors.length ? linearRegression(y, predictors) : null;
    if (model) {
      const highVif = model.coefficients.some(coefficient => (coefficient.vif || 0) > 10);
      ctx.assumptions.push(["Linear regression", "No strong multicollinearity", "VIF below 10", highVif ? "Not met" : "Met", highVif ? "Interpret coefficients cautiously" : "Retained model"]);
      ctx.tests.push({ name: "linear regression", p: model.modelP });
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

  const binaryOutcome = (ctx.brief
    ? selectedCats.map(yesNoField).find(Boolean)
    : ctx.categories.map(yesNoField).find(Boolean));
  if (!regressionTable && binaryOutcome && ctx.grouping && ctx.grouping.key !== binaryOutcome.field.key) {
    const grouping = ctx.grouping;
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
        ctx.tests.push({ name: "logistic regression", p: model.modelP });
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
      ctx.hypotheses.push({ id: `H${ctx.hypotheses.length + 1}`, question: `Is ${corrRows[0][0]} related to ${corrRows[0][1]}?`, h0: "There is no association.", h1: "There is an association." });
      ctx.hypothesisResults.push({ hypothesis: `H${ctx.hypotheses.length}: ${corrRows[0][0]} is related to ${corrRows[0][1]}`, result: `r = ${corrRows[0][3]}, p = ${corrRows[0][4]}`, decision: decision(corrRows[0][4] === "< 0.001" ? 0 : Number(corrRows[0][4]), 0.05) });
    }
    ctx.sections.push({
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
}
