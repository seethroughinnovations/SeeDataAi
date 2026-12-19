import type { InferentialReport, ReportTable } from "@/lib/types";
import {
  bonferroniAlpha, fmt, histogram, summarize,
} from "@/server/analytics/stats";
import type { InferentialDataset } from "./dataset";
import {
  categoryFields, collectRows, completeNumeric, fieldsByBriefKeys, groupValues, numericFields,
  pickGrouping, pickOutcomes, profileCharts,
} from "./dataset";
import { COMPARISON_RE, INTERVENTION_RE, dateRange, findPairs } from "./format";
import type { InferentialContext } from "./context";
import { appendPairedSection } from "./sections/paired";
import { appendGroupSections } from "./sections/groups";
import { appendCategoricalSections } from "./sections/categorical";
import { appendCorrelationSection } from "./sections/correlation";
import { appendDidSection } from "./sections/did";
import { appendReliabilitySection } from "./sections/reliability";

const WHICH_TEST: ReportTable = {
  "title": "Which test, and why",
  "description": "Tests are chosen from the question type and data. If assumptions fail, the listed alternative is used.",
  "headers": [
    "Question type",
    "Data",
    "Test used",
    "If assumptions fail"
  ],
  "rows": [
    [
      "Before vs after, same people",
      "Numeric",
      "Paired t-test",
      "Wilcoxon signed-rank"
    ],
    [
      "Before vs after, same people",
      "Yes/No",
      "McNemar test",
      "Exact McNemar"
    ],
    [
      "Two separate groups",
      "Numeric",
      "Independent t-test",
      "Mann-Whitney U"
    ],
    [
      "Three or more groups",
      "Numeric",
      "One-way ANOVA (+ post-hoc)",
      "Kruskal-Wallis"
    ],
    [
      "Two categorical variables",
      "Categories",
      "Chi-square test",
      "Fisher's exact"
    ],
    [
      "Two numeric variables",
      "Numeric",
      "Pearson correlation",
      "Spearman correlation"
    ],
    [
      "Several predictors of a numeric outcome",
      "Numeric",
      "Linear regression",
      "Robust or transformed model"
    ],
    [
      "Several predictors of a yes/no outcome",
      "Yes/No",
      "Logistic regression",
      "Penalised or exact model"
    ],
    [
      "Change vs a comparison group",
      "Numeric",
      "Difference-in-differences or ANCOVA",
      "Describe why a valid alternative could not be run"
    ]
  ]
};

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
  const hypotheses: InferentialReport["background"]["hypotheses"] = [];
  const hypothesisResults: InferentialReport["interpretation"]["hypotheses"] = [];
  const sections: InferentialReport["results"]["sections"] = [];
  const mainRows: string[][] = [];
  const limitations = [
    `Analysis used ${analysed} recent responses out of ${total} recorded. Results describe this analysed sample.`,
    "Without a documented sampling design, findings should not be treated as population estimates.",
  ];

  const profile = profileCharts(categories, analysed);

  const ctx: InferentialContext = {
    dataset, rows, analysed, total, numeric, categories, brief, selectedNumeric, selectedOutcomes,
    selectedCompareCategories, selectedOutcomeCategories, outcomes, grouping, groupings, selectedKeys,
    pairs, period, titleBase, generatedDate, tests, assumptions, hypotheses, hypothesisResults,
    sections, mainRows, limitations, profile, reliabilityRows: [],
  };

  appendPairedSection(ctx);
  appendGroupSections(ctx);
  appendCategoricalSections(ctx);
  appendCorrelationSection(ctx);
  appendDidSection(ctx);
  appendReliabilitySection(ctx);
  const reliabilityRows = ctx.reliabilityRows;

  if (!assumptions.length) assumptions.push(["—", "No formal test was eligible", "Insufficient paired, grouped or numeric data", "Not met", "Reported as exploratory; no p-value invented"]);
  if (!hypotheses.length) hypotheses.push({ id: "H1", question: `Are there differences or relationships in ${titleBase}?`, h0: "There is no difference or association in the analysed outcomes.", h1: "There is a difference or association in the analysed outcomes." });
  if (!hypothesisResults.length) hypothesisResults.push({ hypothesis: "H1: a valid inferential test could be run", result: "No eligible test", decision: "Fail to reject H0" });
  if (!mainRows.length) {
    const first = outcomes[0];
    const summary = first ? summarize(completeNumeric(first)) : null;
    mainRows.push([first?.label || "No numeric outcome", summary ? fmt(summary.mean) : "—", "—", "—", "No eligible test", "—", "—", "Not significant"]);
  }

  const arm = categories.find(field => field.options.some(option => INTERVENTION_RE.test(option)) && field.options.some(option => COMPARISON_RE.test(option)));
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
