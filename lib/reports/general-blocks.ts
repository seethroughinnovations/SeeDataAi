import { reportTypes } from "@/lib/types/reports";
import type { DocumentBlock, GeneralReport } from "@/lib/types";
import { withReadableNames } from "./display-names";

export function generalDocumentBlocks(source: GeneralReport): DocumentBlock[] {
  const report = withReadableNames(source);
  const blocks: DocumentBlock[] = [
    {
      id: crypto.randomUUID(),
      type: "text",
      title: reportTypes.general,
      text: `Prepared by ${report.details.preparedBy} · ${report.details.preparedDate} · Respondents: ${report.details.respondents}`,
      style: "heading",
    },
    {
      id: crypto.randomUUID(),
      type: "text",
      title: "1. Executive summary",
      text: [report.executive.respondents, ...report.executive.findings, report.executive.dataQuality].join("\n"),
      style: "heading",
    },
    { id: crypto.randomUUID(), type: "text", title: "2. Background and method", text: [report.background.purpose, report.background.methods].join("\n\n"), style: "heading" },
  ];
  for (const section of report.sections) {
    blocks.push({ id: crypto.randomUUID(), type: "text", title: section.title, text: [...section.intro].join("\n\n"), style: "heading" });
    for (const block of section.blocks) {
      blocks.push({ id: crypto.randomUUID(), type: "table", title: block.title, text: [block.table.description, ...block.notes].filter(Boolean).join("\n"), headers: block.table.headers, rows: block.table.rows });
      blocks.push({ id: crypto.randomUUID(), type: "text", title: "Summary", text: block.summary });
      for (const table of block.extraTables || []) {
        blocks.push({ id: crypto.randomUUID(), type: "table", title: table.title, text: table.description, headers: table.headers, rows: table.rows });
      }
      for (const extra of block.extraSummaries) blocks.push({ id: crypto.randomUUID(), type: "text", title: extra.label, text: extra.text });
      if (block.chart?.type === "heatmap") {
        const chart = block.chart;
        blocks.push({
          id: crypto.randomUUID(),
          type: "table",
          title: block.figure || chart.title,
          text: "Correlation heat map: Pearson r, shaded from -1 to +1.",
          headers: ["", ...chart.labels],
          rows: (chart.series || []).map(row => [row.name, ...row.values.map(value => value.toFixed(2))]),
        });
      } else if (block.chart) {
        const chart = block.chart;
        blocks.push({
          id: crypto.randomUUID(),
          type: "chart",
          title: block.figure || chart.title,
          text: chart.subtitle,
          chart: { type: chart.type, labels: chart.labels, values: chart.values, metricLabel: chart.metricLabel, series: chart.series, errors: chart.errors },
        });
      }
      for (const extra of block.extraCharts || []) {
        blocks.push({
          id: crypto.randomUUID(),
          type: "chart",
          title: extra.figure || extra.chart.title,
          text: extra.chart.subtitle,
          chart: { type: extra.chart.type, labels: extra.chart.labels, values: extra.chart.values, metricLabel: extra.chart.metricLabel, series: extra.chart.series, errors: extra.chart.errors },
        });
      }
    }
    if (section.outro.length) blocks.push({ id: crypto.randomUUID(), type: "text", title: section.title, text: section.outro.join("\n") });
  }
  blocks.push(
    { id: crypto.randomUUID(), type: "text", title: `${report.sections.length + 3}. Conclusions and recommendations`, text: [...report.conclusions, ...report.recommendations].join("\n"), style: "heading" },
    { id: crypto.randomUUID(), type: "table", title: "Appendix: questionnaire and variable list", text: report.appendix.description, headers: report.appendix.headers, rows: report.appendix.rows },
  );
  return blocks;
}
