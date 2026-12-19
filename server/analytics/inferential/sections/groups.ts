import type { ReportChart } from "@/lib/types";
import {
  bonferroniAlpha, fmt, fmtP, independentTTest, jarqueBera, kruskalWallis, levene, mannWhitney,
  mean, oneWayAnova, sd, summarize,
} from "@/server/analytics/stats";
import type { InferentialContext } from "../context";
import { groupValues } from "../dataset";
import { ciText, decision, significant } from "../format";

export function appendGroupSections(ctx: InferentialContext) {
  // 4.3 / 4.4 group comparisons
  for (const grouping of ctx.groupings) {
    if (!ctx.outcomes.length) continue;
    const groupCount = groupValues(ctx.outcomes[0], grouping).length;
    if (groupCount === 2) {
      const tableRows: string[][] = [];
      const charts: ReportChart[] = [];
      let reading = "";
      for (const outcome of ctx.outcomes) {
        const groups = groupValues(outcome, grouping);
        if (groups.length !== 2) continue;
        const normalityA = jarqueBera(groups[0].values);
        const normalityB = jarqueBera(groups[1].values);
        const variance = levene(groups.map(group => group.values));
        const normalOk = [normalityA, normalityB].every(item => !Number.isFinite(item.p) || item.p >= 0.05);
        const equalVar = !Number.isFinite(variance.p) || variance.p >= 0.05;
        ctx.assumptions.push([`${outcome.label} by ${grouping.label}`, "Normality of residuals / groups", `Jarque-Bera p = ${fmtP(normalityA.p)} / ${fmtP(normalityB.p)}`, normalOk ? "Met" : "Not met", normalOk ? "Used parametric" : "Switched to Mann-Whitney U"]);
        ctx.assumptions.push([`${outcome.label} by ${grouping.label}`, "Equal variances", `Levene's test, p = ${fmtP(variance.p)}`, equalVar ? "Met" : "Not met", equalVar ? "Standard" : "Welch correction"]);
        if (normalOk) {
          const test = independentTTest(groups[0].values, groups[1].values, !equalVar);
          if (!test) continue;
          tableRows.push([outcome.label, `${test.n1}, ${fmt(test.mean1)} (${fmt(test.sd1)})`, `${test.n2}, ${fmt(test.mean2)} (${fmt(test.sd2)})`, `${fmt(test.diff)} (${ciText(test.ciLow, test.ciHigh)})`, fmt(test.statistic), fmtP(test.p), fmt(test.d)]);
          ctx.tests.push({ name: `groups ${outcome.label}`, p: test.p });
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
          ctx.mainRows.push([outcome.label, fmt(test.mean1), fmt(test.mean2), `${fmt(test.diff)} (${test.mean2 ? fmt(100 * test.diff / test.mean2, 1) : "—"}%)`, test.test, fmtP(test.p), `d = ${fmt(test.d)}`, significant(test.p, 0.05) ? "Significant" : "Not significant"]);
        } else {
          const test = mannWhitney(groups[0].values, groups[1].values);
          if (!test) continue;
          tableRows.push([outcome.label, `${test.n1}, ${fmt(mean(groups[0].values))} (${fmt(sd(groups[0].values))})`, `${test.n2}, ${fmt(mean(groups[1].values))} (${fmt(sd(groups[1].values))})`, `${fmt(mean(groups[0].values) - mean(groups[1].values))} (rank test)`, fmt(test.statistic), fmtP(test.p), `r = ${fmt(test.r)}`]);
          ctx.tests.push({ name: `mw ${outcome.label}`, p: test.p });
          if (!reading) reading = `${groups[0].name} and ${groups[1].name} were compared on ${outcome.label} with Mann-Whitney U = ${fmt(test.statistic)}, p = ${fmtP(test.p)}, r = ${fmt(test.r)}. ${significant(test.p, 0.05) ? "This difference is statistically significant." : "The groups did not differ significantly."}`;
          ctx.mainRows.push([outcome.label, fmt(mean(groups[0].values)), fmt(mean(groups[1].values)), fmt(mean(groups[0].values) - mean(groups[1].values)), test.test, fmtP(test.p), `r = ${fmt(test.r)}`, significant(test.p, 0.05) ? "Significant" : "Not significant"]);
        }
      }
      if (tableRows.length) {
        const names = groupValues(ctx.outcomes[0], grouping);
        ctx.hypotheses.push({ id: ctx.hypotheses.length ? `H${ctx.hypotheses.length + 1}` : "H1", question: `Do ${names[0]?.name} and ${names[1]?.name} differ in ${ctx.outcomes[0].label}?`, h0: `There is no difference in mean ${ctx.outcomes[0].label} between groups.`, h1: `Mean ${ctx.outcomes[0].label} differs between groups.` });
        const p = ctx.tests[ctx.tests.length - 1]?.p ?? NaN;
        ctx.hypothesisResults.push({ hypothesis: `${ctx.hypotheses[ctx.hypotheses.length - 1].id}: groups differ on ${ctx.outcomes[0].label}`, result: `p = ${fmtP(p)}`, decision: decision(p, 0.05) });
        ctx.sections.push({
          id: ctx.sections.some(section => section.id === "4.3") ? `4.3.${ctx.sections.filter(section => section.id.startsWith("4.3")).length + 1}` : "4.3",
          title: "4.3 Comparing two groups (independent t-test or Mann-Whitney U)",
          tables: [{ title: `Two-group comparison by ${grouping.label}`, description: `Group A = ${names[0]?.name}; Group B = ${names[1]?.name}.`, headers: ["Outcome", "Group A: n, mean (SD)", "Group B: n, mean (SD)", "Difference (95% CI)", "t or U", "p-value", "Effect size (d)"], rows: tableRows }],
          charts,
          reading,
        });
      }
    } else if (groupCount >= 3) {
      const outcome = ctx.outcomes[0];
      const groups = groupValues(outcome, grouping);
      const variance = levene(groups.map(group => group.values));
      const normalOk = groups.every(group => { const check = jarqueBera(group.values); return !Number.isFinite(check.p) || check.p >= 0.05; });
      const equalVar = !Number.isFinite(variance.p) || variance.p >= 0.05;
      ctx.assumptions.push([`${outcome.label} across ${grouping.label}`, "Normality within groups", "Jarque-Bera on each group", normalOk ? "Met" : "Not met", normalOk ? "Used parametric" : "Switched to Kruskal-Wallis"]);
      ctx.assumptions.push([`${outcome.label} across ${grouping.label}`, "Equal variances", `Levene's test, p = ${fmtP(variance.p)}`, equalVar ? "Met" : "Not met", equalVar ? "Standard" : "Interpret ANOVA cautiously"]);
      const test = normalOk && equalVar ? oneWayAnova(groups) : kruskalWallis(groups);
      if (test) {
        ctx.tests.push({ name: `multi ${outcome.label}`, p: test.p });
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
        ctx.hypotheses.push({ id: ctx.hypotheses.length ? `H${ctx.hypotheses.length + 1}` : "H1", question: `Does ${outcome.label} differ across ${grouping.label} groups?`, h0: `There is no difference in mean ${outcome.label} across groups.`, h1: `Mean ${outcome.label} differs across groups.` });
        ctx.hypothesisResults.push({ hypothesis: `${ctx.hypotheses[ctx.hypotheses.length - 1].id}: ${outcome.label} differs across ${grouping.label}`, result: `${test.test} p = ${fmtP(test.p)}`, decision: decision(test.p, 0.05) });
        const reading = `Mean ${outcome.label} ${significant(test.p, 0.05) ? "differed" : "did not differ significantly"} across ${groups.length} groups (${test.test === "One-way ANOVA" ? `F(${test.df1}, ${test.df2})` : "H"} = ${fmt(test.f)}, p = ${fmtP(test.p)}, η² = ${fmt(test.eta2)}). ${pairHit ? `The difference was between ${pairHit[0]}.` : "No pairwise comparison remained significant after Bonferroni adjustment."} Bonferroni alpha for post-hoc tests was ${fmt(alphaAdj, 3)}.`;
        ctx.mainRows.push([outcome.label, fmt(test.groups[0]?.mean ?? NaN), fmt(test.groups[1]?.mean ?? NaN), "See 4.4", test.test, fmtP(test.p), `η² = ${fmt(test.eta2)}`, significant(test.p, 0.05) ? "Significant" : "Not significant"]);
        ctx.sections.push({
          id: ctx.sections.some(section => section.id === "4.4") ? `4.4.${ctx.sections.filter(section => section.id.startsWith("4.4")).length + 1}` : "4.4",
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
}
