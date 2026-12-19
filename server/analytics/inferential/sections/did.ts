import {
  fmt, fmtP, independentTTest, mean,
} from "@/server/analytics/stats";
import type { InferentialContext } from "../context";
import { COMPARISON_RE, INTERVENTION_RE, ciText, significant } from "../format";

export function appendDidSection(ctx: InferentialContext) {
  // 4.7 DiD if intervention/comparison and pre/post exist
  const arm = ctx.categories.find(field => field.options.some(option => INTERVENTION_RE.test(option)) && field.options.some(option => COMPARISON_RE.test(option)));
  if (arm && ctx.pairs.length) {
    const pair = ctx.pairs[0];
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
        ctx.tests.push({ name: "did", p: test.p });
        const did = a.change - b.change;
        const reading = `The intervention group improved by ${fmt(a.change)} against ${fmt(b.change)} in the comparison group, a net difference of ${fmt(did)} points (p = ${fmtP(test.p)}). ${significant(test.p, 0.05) ? "The programme is associated with a significant net gain." : "The net gain is not statistically significant."}`;
        ctx.sections.push({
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
}
