import {
  chiSquareIndependence, fisherExact2x2, fmt, fmtP, mcNemar, oddsRatio,
} from "@/server/analytics/stats";
import type { InferentialContext } from "../context";
import { contingency, yesNoField } from "../dataset";
import { NO_RE, POST_RE, PRE_RE, YES_RE, decision, percent, significant } from "../format";

export function appendCategoricalSections(ctx: InferentialContext) {
  // 4.5 categorical
  const binary = ctx.categories.map(yesNoField).find(Boolean);
  const selectedCats = [...ctx.selectedOutcomeCategories, ...ctx.selectedCompareCategories].filter((field, index, list) => list.findIndex(item => item.key === field.key) === index);
  const catOutcome = ctx.selectedOutcomeCategories[0]
    || (!ctx.brief ? (binary?.field || ctx.categories.find(field => field !== ctx.grouping && field.options.length >= 2 && field.options.length <= 5)) : undefined);
  if (ctx.grouping && catOutcome && ctx.grouping.key !== catOutcome.key) {
    const yn = yesNoField(catOutcome);
    const built = contingency(catOutcome, ctx.grouping, yn?.yes);
    if (built) {
      const chi = chiSquareIndependence(built.table);
      if (chi) {
        const useFisher = chi.minExpected < 5 && built.table.length === 2 && built.table[0].length === 2;
        const fisher = useFisher ? fisherExact2x2(built.table) : null;
        const testName = fisher ? fisher.test : chi.test;
        const statistic = fisher ? fisher.statistic : chi.statistic;
        const p = fisher ? fisher.p : chi.p;
        const effect = built.table.length === 2 && built.table[0].length === 2 ? `OR = ${fmt(oddsRatio(built.table))}` : `V = ${fmt(chi.v)}`;
        ctx.assumptions.push([`${catOutcome.label} by ${ctx.grouping.label}`, "Expected counts of 5 or more", `Minimum expected count = ${fmt(chi.minExpected)}`, chi.minExpected >= 5 ? "Met" : "Not met", chi.minExpected >= 5 ? "Chi-square" : fisher ? "Fisher's exact" : "Chi-square with caution"]);
        ctx.tests.push({ name: `cat ${catOutcome.label}`, p });
        const yesLabel = yn?.yes || built.rowLabels[0];
        const groupA = built.colLabels[0], groupB = built.colLabels[1] || built.colLabels[0];
        const aYes = built.table[0][0], aN = chi.colSums[0], bYes = built.table[0][1] || 0, bN = chi.colSums[1] || 0;
        const reading = `${percent(aYes, aN)} of ${groupA} reported ${yesLabel} compared with ${percent(bYes, bN)} of ${groupB} (${testName} = ${fmt(statistic)}, p = ${fmtP(p)}, ${effect}). ${significant(p, 0.05) ? "The association is statistically significant." : "No significant association was found."}`;
        if (!ctx.mainRows.length) ctx.mainRows.push([catOutcome.label, percent(aYes, aN), percent(bYes, bN), `${percent(aYes, aN)} vs ${percent(bYes, bN)}`, testName, fmtP(p), effect, significant(p, 0.05) ? "Significant" : "Not significant"]);
        ctx.hypotheses.push({ id: `H${ctx.hypotheses.length + 1}`, question: `Is ${ctx.grouping.label} associated with ${catOutcome.label}?`, h0: "There is no association.", h1: "There is an association." });
        ctx.hypothesisResults.push({ hypothesis: `H${ctx.hypotheses.length}: ${ctx.grouping.label} is associated with ${catOutcome.label}`, result: `p = ${fmtP(p)}`, decision: decision(p, 0.05) });
        ctx.sections.push({
          id: "4.5",
          title: "4.5 Categorical outcomes (chi-square, Fisher's exact, McNemar)",
          tables: [{
            title: `${catOutcome.label} by ${ctx.grouping.label}`,
            description: "Counts and column percentages.",
            headers: ["Variable", "Category", "Group A n (%)", "Group B n (%)", "Test", "Statistic", "p-value", "Effect size"],
            rows: [[catOutcome.label, yesLabel, `${aYes} (${percent(aYes, aN)})`, `${bYes} (${percent(bYes, bN)})`, testName, fmt(statistic), fmtP(p), effect]],
          }],
          charts: [{
            title: `${catOutcome.label} by ${ctx.grouping.label}`,
            subtitle: `Percentage by ${ctx.grouping.label}`,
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
  const preYes = (ctx.brief ? selectedCats : ctx.categories).find(field => PRE_RE.test(field.label) && yesNoField(field));
  const postYes = preYes && ctx.categories.find(field => field.formTitle === preYes.formTitle && POST_RE.test(field.label) && yesNoField(field));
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
      ctx.tests.push({ name: "mcnemar", p: test.p });
      const existing = ctx.sections.find(section => section.id === "4.5");
      const row = [preYes.label, "Yes", `${n} ctx.pairs`, `${b} yes→no; ${c} no→yes`, test.test, fmt(test.statistic), fmtP(test.p), `OR = ${fmt(test.or)}`];
      if (existing) existing.tables[0].rows.push(row);
      else ctx.sections.push({
        id: "4.5",
        title: "4.5 Categorical outcomes (chi-square, Fisher's exact, McNemar)",
        tables: [{ title: "Paired yes/no change", description: "McNemar test on matched responses.", headers: ["Variable", "Category", "Group A n (%)", "Group B n (%)", "Test", "Statistic", "p-value", "Effect size"], rows: [row] }],
        charts: [],
        reading: `Paired yes/no responses were tested with ${test.test} (statistic = ${fmt(test.statistic)}, p = ${fmtP(test.p)}). ${significant(test.p, 0.05) ? "The change is statistically significant." : "No significant paired change was found."}`,
      });
    }
  }
}
