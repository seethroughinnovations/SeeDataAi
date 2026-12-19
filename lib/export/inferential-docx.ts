import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import { CHART_DISPLAY, renderReportChartPng } from "@/lib/export/chart-image";
import type { InferentialReport, ReportChart, ReportTable } from "@/lib/types";

const NAVY = "1B4F72";
const INK = "1B2838";
const MUTED = "5C6B7A";
const LINE = "D5DEE8";
const HEADER_FILL = "1B4F72";
const ALT_FILL = "F4F7FB";
const PAGE_WIDTH = 10466;

type DocChild = Paragraph | Table;

const thin = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const tableBorders = { top: thin, bottom: thin, left: thin, right: thin, insideHorizontal: thin, insideVertical: thin };

function run(text: string, options: { bold?: boolean; italics?: boolean; size?: number; color?: string; font?: string } = {}) {
  return new TextRun({
    text: text || " ",
    bold: options.bold,
    italics: options.italics,
    size: options.size ?? 22,
    color: options.color ?? INK,
    font: options.font ?? "Calibri",
  });
}

function para(text: string, options: { bold?: boolean; italics?: boolean; size?: number; color?: string; after?: number; before?: number; align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}) {
  return new Paragraph({
    spacing: { before: options.before ?? 0, after: options.after ?? 140, line: 276 },
    alignment: options.align,
    children: [run(text, options)],
  });
}

function heading(text: string, level: (typeof HeadingLevel)[keyof typeof HeadingLevel] = HeadingLevel.HEADING_1) {
  return new Paragraph({
    heading: level,
    spacing: { before: level === HeadingLevel.HEADING_1 ? 220 : 160, after: 80 },
    border: level === HeadingLevel.HEADING_1 ? { bottom: { style: BorderStyle.SINGLE, size: 8, color: NAVY, space: 4 } } : undefined,
    children: [run(text, { bold: true, size: level === HeadingLevel.HEADING_1 ? 32 : 26, color: NAVY })],
  });
}

function labeled(label: string, text: string) {
  return new Paragraph({
    spacing: { after: 140, line: 276 },
    children: [run(`${label} `, { bold: true, size: 22 }), run(text, { size: 22 })],
  });
}

function caption(text: string) {
  return para(text, { italics: true, size: 18, color: MUTED, after: 180, before: 40 });
}

function cell(text: string, width: number, options: { header?: boolean; alt?: boolean; bold?: boolean; size?: number } = {}) {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    shading: { type: ShadingType.CLEAR, fill: options.header ? HEADER_FILL : options.alt ? ALT_FILL : "FFFFFF" },
    margins: { top: 60, bottom: 60, left: 80, right: 80 },
    children: [new Paragraph({
      spacing: { after: 0, line: 240 },
      children: [run(text, { bold: options.header || options.bold, size: options.size ?? (options.header ? 16 : 18), color: options.header ? "FFFFFF" : INK })],
    })],
  });
}

function wordTable(headers: string[], rows: string[][]) {
  const columns = Math.max(headers.length, 1);
  const width = Math.floor(PAGE_WIDTH / columns);
  const widths = Array.from({ length: columns }, () => width);
  const size = columns > 7 ? 14 : columns > 5 ? 16 : 18;
  return new Table({
    width: { size: PAGE_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: tableBorders,
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: headers.map((header, i) => cell(header, widths[i], { header: true, size })),
      }),
      ...rows.map((row, r) => new TableRow({
        cantSplit: true,
        children: headers.map((_, i) => cell(row[i] ?? "", widths[i], { alt: r % 2 === 1, size })),
      })),
    ],
  });
}

function titleKey(value: string) {
  return value.toLowerCase().replace(/^\d+(?:\.\d+)*\.?\s*/, "").replace(/\s+/g, " ").trim();
}

function reportTable(table: ReportTable, underHeading = ""): DocChild[] {
  const blocks: DocChild[] = [];
  if (table.title && titleKey(table.title) !== titleKey(underHeading)) blocks.push(heading(table.title, HeadingLevel.HEADING_3));
  if (table.description) blocks.push(para(table.description, { size: 20, color: MUTED, after: 100 }));
  blocks.push(wordTable(table.headers, table.rows));
  blocks.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
  return blocks;
}

function detailsTable(report: InferentialReport) {
  const details = report.details;
  return wordTable(
    ["Item", "Details"],
    [
      ["Title", details.title],
      ["Programme / project", details.programme],
      ["Organisation", details.organisation],
      ["Study design", details.studyDesign],
      ["Data collection period", `${details.periodStart} to ${details.periodEnd}`],
      ["Prepared by / date", `${details.preparedBy}, ${details.preparedDate}`],
      ["Statistical software", details.software],
    ],
  );
}

export function inferentialCharts(report: InferentialReport): ReportChart[] {
  return [...report.results.sampleProfile.charts, ...report.results.sections.flatMap(section => section.charts)];
}

async function chartBlock(chart: ReportChart, figure: number, images: Map<ReportChart, Uint8Array>): Promise<DocChild[]> {
  const data = images.get(chart);
  if (!data) return [];
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 60 },
      children: [new ImageRun({
        type: "png",
        data,
        transformation: CHART_DISPLAY,
        altText: { name: chart.title, description: chart.subtitle || chart.title, title: chart.title },
      })],
    }),
    caption(`Figure ${figure}. ${chart.title}${chart.insight ? ` — ${chart.insight}` : ""}`),
  ];
}

export function inferentialDocxName(report: InferentialReport) {
  const slug = report.details.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 80) || "inferential-report";
  return `${slug}.docx`;
}

export async function buildInferentialDocx(report: InferentialReport) {
  const charts = inferentialCharts(report);
  const images = new Map<ReportChart, Uint8Array>();
  for (const chart of charts) images.set(chart, await renderReportChartPng(chart));

  let figure = 0;
  const children: DocChild[] = [
    para("INFERENTIAL STATISTICAL ANALYSIS REPORT", { bold: true, size: 18, color: NAVY, after: 80 }),
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 80 },
      children: [run(report.details.title, { bold: true, size: 40, color: NAVY })],
    }),
    para(`${report.details.programme}  ·  ${report.details.studyDesign}`, { size: 22, color: MUTED, after: 200 }),
    detailsTable(report),
    new Paragraph({ spacing: { after: 80 }, children: [] }),

    heading("Executive summary"),
    labeled("Question.", report.executive.question),
    labeled("Design and sample.", report.executive.designAndSample),
    ...reportTable(report.executive.mainResults),
    labeled("In plain words.", report.executive.plainWords),
    labeled("Main recommendations.", report.executive.recommendations.map((item, i) => `${i + 1}) ${item}`).join(" ")),

    heading("1. Background, questions and hypotheses"),
    para(report.background.text),
    wordTable(
      ["#", "Research question", "Null hypothesis (H0)", "Alternative hypothesis (H1)"],
      report.background.hypotheses.map(item => [item.id, item.question, item.h0, item.h1]),
    ),
    new Paragraph({ spacing: { after: 60 }, children: [] }),

    heading("2. Study design and sample"),
    ...reportTable(report.design.table, "2. Study design and sample"),
    labeled("Comparability at baseline.", report.design.comparability),

    heading("3. Data preparation and analysis plan"),
    labeled("Cleaning.", report.preparation.cleaning),
    labeled("Significance level.", report.preparation.significance),
    ...reportTable(report.preparation.whichTest),
    ...reportTable(report.preparation.assumptions),
    labeled("Effect sizes used.", report.preparation.effectSizes),

    heading("4. Results"),
    ...reportTable(report.results.sampleProfile.table),
  ];

  for (const chart of report.results.sampleProfile.charts) {
    figure += 1;
    children.push(...await chartBlock(chart, figure, images));
  }

  for (const section of report.results.sections) {
    children.push(heading(section.title, HeadingLevel.HEADING_2));
    for (const table of section.tables) children.push(...reportTable(table, section.title));
    for (const note of section.notes || []) children.push(para(note, { italics: true, size: 20, color: MUTED }));
    for (const chart of section.charts) {
      figure += 1;
      children.push(...await chartBlock(chart, figure, images));
    }
    children.push(labeled("Reading the table.", section.reading));
  }

  children.push(
    heading("5. Interpretation"),
    labeled("What the tests tell us.", report.interpretation.summary),
    wordTable(
      ["Hypothesis", "Result", "Decision"],
      report.interpretation.hypotheses.map(item => [item.hypothesis, item.result, item.decision]),
    ),
    new Paragraph({ spacing: { after: 60 }, children: [] }),
    labeled("Statistical vs practical importance.", report.interpretation.statisticalVsPractical),
    labeled("Possible explanations.", report.interpretation.possibleExplanations),

    heading("6. Conclusions"),
    ...report.conclusions.map((item, i) => para(`${i + 1}. ${item}`)),

    heading("7. Recommendations"),
    wordTable(
      ["#", "Recommendation", "Based on", "For whom", "Priority", "When"],
      report.recommendations.map((item, i) => [String(i + 1), item.recommendation, item.basedOn, item.forWhom, item.priority, item.when]),
    ),
    new Paragraph({ spacing: { after: 60 }, children: [] }),

    heading("8. Limitations"),
    ...report.limitations.map((item, i) => para(`${i + 1}. ${item}`)),

    heading("Annexes"),
    ...report.annexes.map(item => para(item)),
  );

  const document = new Document({
    creator: "See Through",
    title: report.details.title,
    description: "Inferential statistical analysis report",
    styles: {
      default: { document: { run: { font: "Calibri", size: 22 } } },
    },
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1000, right: 720, bottom: 1000, left: 720, header: 500, footer: 500 },
        },
      },
      headers: {
        default: new Header({
          children: [new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: NAVY, space: 6 } },
            spacing: { after: 80 },
            children: [
              run("See Through", { bold: true, size: 18, color: NAVY }),
              run("   ·   Inferential analysis report", { size: 18, color: MUTED }),
            ],
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            border: { top: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 8 } },
            alignment: AlignmentType.RIGHT,
            children: [run("See Through  ·  Inferential analysis report", { size: 16, color: MUTED })],
          })],
        }),
      },
      children,
    }],
  });

  return Packer.toBlob(document);
}

export function downloadDocx(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
