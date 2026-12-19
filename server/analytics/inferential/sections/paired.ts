import type { ReportChart } from "@/lib/types";
import {
  fmt, fmtP, interpretD, jarqueBera, mean, pairedTTest, sd, summarize, wilcoxonSignedRank,
} from "@/server/analytics/stats";
import type { InferentialContext } from "../context";
import { ciText, decision, defaultReadingPaired, pairedComplete, significant } from "../format";

export function appendPairedSection(ctx: InferentialContext) {
  // 4.2 paired pre/post
  const pairedRows: string[][] = [];
  const pairedCharts: ReportChart[] = [];
  let pairedReading = "";
  for (const pair of ctx.pairs.slice(0, 3)) {
    const { preVals, postVals } = pairedComplete(pair.pre, pair.post);
    if (preVals.length < 3) continue;
    const diffs = postVals.map((value, i) => value - preVals[i]);
    const normality = jarqueBera(diffs);
    const useParametric = !Number.isFinite(normality.p) || normality.p >= 0.05;
    ctx.assumptions.push([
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
      ctx.tests.push({ name: `paired ${pair.label}`, p: test.p });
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
      ctx.tests.push({ name: `wilcoxon ${pair.label}`, p: test.p });
      if (!pairedReading) pairedReading = `Median-sensitive change in ${pair.label} was tested with Wilcoxon signed-rank (W = ${fmt(test.statistic)}, p = ${fmtP(test.p)}, r = ${fmt(test.r)}). ${significant(test.p, 0.05) ? "The change is statistically significant." : `We cannot conclude that ${pair.label} changed.`}`;
    }
  }
  if (pairedRows.length) {
    ctx.hypotheses.push({ id: "H1", question: `Did ${ctx.pairs[0].label} change after the programme?`, h0: `There is no change in mean ${ctx.pairs[0].label} between pre and post.`, h1: `Mean ${ctx.pairs[0].label} differs between pre and post.` });
    const firstP = ctx.tests.find(test => test.name.includes(ctx.pairs[0].label))?.p ?? NaN;
    ctx.hypothesisResults.push({ hypothesis: `H1: ${ctx.pairs[0].label} changed from pre to post`, result: `p = ${fmtP(firstP)}`, decision: decision(firstP, 0.05) });
    ctx.sections.push({
      id: "4.2",
      title: "4.2 Before vs after (paired t-test or Wilcoxon)",
      tables: [{ title: "Before vs after", description: "% change = (Post − Pre) ÷ Pre × 100.", headers: ["Outcome", "n pairs", "Pre mean (SD)", "Post mean (SD)", "Mean difference (95% CI)", "% change", "t or Z", "df", "p-value", "Effect size (d)"], rows: pairedRows }],
      charts: pairedCharts,
      reading: pairedReading,
      notes: ["% change = (Post − Pre) ÷ Pre × 100."],
    });
  }
}
