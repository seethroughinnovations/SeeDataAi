import type { DocumentBlock, InferentialReport } from "../lib/types";

export function inferentialDocumentBlocks(report: InferentialReport): DocumentBlock[] {
  const blocks: DocumentBlock[] = [
    { id: crypto.randomUUID(), type: "text", title: report.details.title, text: [report.executive.question, report.executive.designAndSample, report.executive.plainWords].filter(Boolean).join("\n\n"), style: "heading" },
    { id: crypto.randomUUID(), type: "table", title: report.executive.mainResults.title, text: report.executive.mainResults.description, headers: report.executive.mainResults.headers, rows: report.executive.mainResults.rows },
    { id: crypto.randomUUID(), type: "text", title: "1. Background, questions and hypotheses", text: report.background.text },
    { id: crypto.randomUUID(), type: "table", title: "Research questions and hypotheses", text: "", headers: ["#", "Research question", "Null hypothesis (H0)", "Alternative hypothesis (H1)"], rows: report.background.hypotheses.map(item => [item.id, item.question, item.h0, item.h1]) },
    { id: crypto.randomUUID(), type: "table", title: report.design.table.title, text: report.design.comparability, headers: report.design.table.headers, rows: report.design.table.rows },
    { id: crypto.randomUUID(), type: "text", title: "3. Data preparation and analysis plan", text: [report.preparation.cleaning, report.preparation.significance, report.preparation.effectSizes].join("\n\n") },
    { id: crypto.randomUUID(), type: "table", title: report.preparation.whichTest.title, text: report.preparation.whichTest.description, headers: report.preparation.whichTest.headers, rows: report.preparation.whichTest.rows },
    { id: crypto.randomUUID(), type: "table", title: report.preparation.assumptions.title, text: report.preparation.assumptions.description, headers: report.preparation.assumptions.headers, rows: report.preparation.assumptions.rows },
    { id: crypto.randomUUID(), type: "table", title: report.results.sampleProfile.table.title, text: report.results.sampleProfile.table.description, headers: report.results.sampleProfile.table.headers, rows: report.results.sampleProfile.table.rows },
  ];
  for (const chart of report.results.sampleProfile.charts) {
    blocks.push({ id: crypto.randomUUID(), type: "chart", title: chart.title, text: [chart.subtitle, chart.insight].filter(Boolean).join("\n\n"), chart: { type: chart.type, labels: chart.labels, values: chart.values, metricLabel: chart.metricLabel, series: chart.series, errors: chart.errors } });
  }
  for (const section of report.results.sections) {
    blocks.push({ id: crypto.randomUUID(), type: "text", title: section.title, text: section.reading, style: "heading" });
    for (const table of section.tables) blocks.push({ id: crypto.randomUUID(), type: "table", title: table.title, text: table.description, headers: table.headers, rows: table.rows });
    for (const chart of section.charts) blocks.push({ id: crypto.randomUUID(), type: "chart", title: chart.title, text: [chart.subtitle, chart.insight].filter(Boolean).join("\n\n"), chart: { type: chart.type, labels: chart.labels, values: chart.values, metricLabel: chart.metricLabel, series: chart.series, errors: chart.errors } });
  }
  blocks.push(
    { id: crypto.randomUUID(), type: "text", title: "5. Interpretation", text: [report.interpretation.summary, report.interpretation.statisticalVsPractical, report.interpretation.possibleExplanations].join("\n\n") },
    { id: crypto.randomUUID(), type: "table", title: "Hypothesis decisions", text: "", headers: ["Hypothesis", "Result", "Decision"], rows: report.interpretation.hypotheses.map(item => [item.hypothesis, item.result, item.decision]) },
    { id: crypto.randomUUID(), type: "text", title: "6. Conclusions", text: report.conclusions.map((item, i) => `${i + 1}. ${item}`).join("\n") },
    { id: crypto.randomUUID(), type: "table", title: "7. Recommendations", text: "", headers: ["#", "Recommendation", "Based on", "For whom", "Priority", "When"], rows: report.recommendations.map((item, i) => [String(i + 1), item.recommendation, item.basedOn, item.forWhom, item.priority, item.when]) },
    { id: crypto.randomUUID(), type: "text", title: "8. Limitations", text: report.limitations.map((item, i) => `${i + 1}. ${item}`).join("\n") },
    { id: crypto.randomUUID(), type: "text", title: "Annexes", text: report.annexes.join("\n") },
  );
  return blocks.slice(0, 1000);
}
