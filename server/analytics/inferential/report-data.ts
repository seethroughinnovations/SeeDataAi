import type { InferentialReport, ReportData } from "@/lib/types";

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
