import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableOfContents,
  TabStopType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import { chartToken, embedNativeCharts } from "@/lib/export/docx-charts";
import { CHART_DISPLAY, renderReportChartPng } from "@/lib/export/chart-image";
import type { InferentialReport, ReportChart, ReportTable } from "@/lib/types";

const NAVY = "1B4F72";
const INK = "1F2933";
const MUTED = "5C6B7A";
const LINE = "D5DEE8";
const HEADER_FILL = NAVY;
const ALT_FILL = "EEF3F8";
const TINT = "E4ECF4";
const PAGE_WIDTH = 9638;
const FONT = "Calibri";

type DocChild = Paragraph | Table | TableOfContents;

const thin = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const tableBorders = { top: { style: BorderStyle.SINGLE, size: 8, color: NAVY }, bottom: { style: BorderStyle.SINGLE, size: 8, color: NAVY }, left: none, right: none, insideHorizontal: thin, insideVertical: none };

function run(text: string, options: { bold?: boolean; italics?: boolean; size?: number; color?: string; font?: string } = {}) {
  return new TextRun({
    text: text || " ",
    bold: options.bold,
    italics: options.italics,
    size: options.size ?? 22,
    color: options.color ?? INK,
    font: options.font ?? FONT,
  });
}

function para(text: string, options: { bold?: boolean; italics?: boolean; size?: number; color?: string; after?: number; before?: number; align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}) {
  return new Paragraph({
    spacing: { before: options.before ?? 0, after: options.after ?? 140, line: 288 },
    alignment: options.align,
    children: [run(text, options)],
  });
}

function heading(text: string, level: (typeof HeadingLevel)[keyof typeof HeadingLevel] = HeadingLevel.HEADING_1) {
  return new Paragraph({ heading: level, children: [new TextRun({ text })] });
}

function labeled(label: string, text: string) {
  return new Paragraph({
    spacing: { after: 140, line: 288 },
    children: [run(`${label} `, { bold: true, size: 22, color: NAVY }), run(text, { size: 22 })],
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
  const narrow = headers[0] === "#" && columns > 2;
  const first = narrow ? 500 : 0;
  const rest = Math.floor((PAGE_WIDTH - first) / (narrow ? columns - 1 : columns));
  const widths = Array.from({ length: columns }, (_, i) => (narrow && i === 0 ? first : rest));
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

function coverRow(label: string, value: string) {
  return new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        width: { size: 2800, type: WidthType.DXA },
        borders: { top: none, left: none, right: none, bottom: thin },
        margins: { top: 90, bottom: 90, left: 0, right: 80 },
        children: [new Paragraph({ spacing: { after: 0 }, children: [run(label.toUpperCase(), { bold: true, size: 16, color: NAVY })] })],
      }),
      new TableCell({
        width: { size: PAGE_WIDTH - 2800, type: WidthType.DXA },
        borders: { top: none, left: none, right: none, bottom: thin },
        margins: { top: 90, bottom: 90, left: 80, right: 0 },
        children: [new Paragraph({ spacing: { after: 0 }, children: [run(value, { size: 21 })] })],
      }),
    ],
  });
}

function coverPage(report: InferentialReport): DocChild[] {
  const d = report.details;
  return [
    new Paragraph({ spacing: { before: 1800, after: 160 }, children: [run("INFERENTIAL STATISTICAL ANALYSIS REPORT", { bold: true, size: 22, color: NAVY })] }),
    new Paragraph({
      spacing: { before: 0, after: 360 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 36, color: NAVY, space: 1 } },
      children: [],
    }),
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { before: 0, after: 240, line: 276 },
      children: [run(d.title, { bold: true, size: 56, color: INK })],
    }),
    para(`${d.programme}  ·  ${d.studyDesign}`, { size: 26, color: MUTED, after: 1400 }),
    new Table({
      width: { size: PAGE_WIDTH, type: WidthType.DXA },
      columnWidths: [2800, PAGE_WIDTH - 2800],
      layout: TableLayoutType.FIXED,
      borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none },
      rows: [
        coverRow("Organisation", d.organisation),
        coverRow("Data collection period", `${d.periodStart} to ${d.periodEnd}`),
        coverRow("Prepared by", d.preparedBy),
        coverRow("Date", d.preparedDate),
        coverRow("Statistical software", d.software),
      ],
    }),
  ];
}

export function inferentialCharts(report: InferentialReport): ReportChart[] {
  return [...report.results.sampleProfile.charts, ...report.results.sections.flatMap(section => section.charts)];
}

function chartBlock(chart: ReportChart, figure: number, images: Map<ReportChart, Uint8Array> | null): DocChild[] {
  const figureCaption = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 20, after: 220, line: 264 },
    children: [
      run(`Figure ${figure}. `, { bold: true, size: 18, color: NAVY }),
      run(`${chart.title}${chart.insight ? ` — ${chart.insight}` : ""}`, { italics: true, size: 18, color: MUTED }),
    ],
  });
  const data = images?.get(chart);
  const visual = data
    ? new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      spacing: { before: 120, after: 40 },
      children: [new ImageRun({
        type: "png",
        data,
        transformation: CHART_DISPLAY,
        altText: { name: chart.title, description: chart.subtitle || chart.title, title: chart.title },
      })],
    })
    : new Paragraph({ keepNext: true, children: [new TextRun({ text: chartToken(figure) })] });
  return [visual, figureCaption];
}

export function inferentialDocxName(report: InferentialReport) {
  const slug = report.details.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 80) || "inferential-report";
  return `${slug}.docx`;
}

/**
 * `native` charts are real, editable Word charts (used for the download).
 * The in-browser preview cannot draw them, so it uses image charts instead.
 */
export async function buildInferentialDocx(report: InferentialReport, options: { native?: boolean } = {}) {
  const native = options.native ?? true;
  const charts = inferentialCharts(report);
  const images = native ? null : new Map<ReportChart, Uint8Array>();
  if (images) for (const chart of charts) images.set(chart, await renderReportChartPng(chart));

  let figure = 0;
  const children: DocChild[] = [
    ...(native ? [new Paragraph({ spacing: { after: 160 }, children: [run("Contents", { bold: true, size: 32, color: NAVY })] }), new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-2" }), new Paragraph({ pageBreakBefore: true, children: [] })] : []),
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
    children.push(...chartBlock(chart, figure, images));
  }

  for (const section of report.results.sections) {
    children.push(heading(section.title, HeadingLevel.HEADING_2));
    for (const table of section.tables) children.push(...reportTable(table, section.title));
    for (const note of section.notes || []) children.push(para(note, { italics: true, size: 20, color: MUTED }));
    for (const chart of section.charts) {
      figure += 1;
      children.push(...chartBlock(chart, figure, images));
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

  const h = (size: number, before: number, after: number, border = false) => ({
    run: { font: FONT, bold: true, color: NAVY, size },
    paragraph: {
      keepNext: true,
      keepLines: true,
      spacing: { before, after },
      ...(border ? { border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: NAVY, space: 4 } } } : {}),
    },
  });
  const margin = { top: 1304, right: 1134, bottom: 1247, left: 1134, header: 600, footer: 560 };
  const page = { size: { width: 11906, height: 16838 }, margin };

  const document = new Document({
    creator: "See Through",
    title: report.details.title,
    description: "Inferential statistical analysis report",
    features: native ? { updateFields: true } : undefined,
    styles: {
      default: { document: { run: { font: FONT, size: 22, color: INK } } },
      paragraphStyles: [
        { id: "Title", name: "Title", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(56, 0, 200) },
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(32, 360, 160, true) },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(26, 280, 100) },
        { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(23, 200, 80) },
      ],
    },
    sections: [
      { properties: { page }, children: coverPage(report) },
      {
        properties: { page: { ...page, pageNumbers: { start: 1 } } },
        headers: {
          default: new Header({
            children: [new Paragraph({
              border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: NAVY, space: 6 } },
              tabStops: [{ type: TabStopType.RIGHT, position: PAGE_WIDTH }],
              children: [
                run("INFERENTIAL STATISTICAL ANALYSIS REPORT", { bold: true, size: 16, color: NAVY }),
                new TextRun({ text: `\t${report.details.title}`, size: 16, color: MUTED, font: FONT }),
              ],
            })],
          }),
        },
        footers: {
          default: new Footer({
            children: [new Paragraph({
              border: { top: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 8 } },
              tabStops: [{ type: TabStopType.RIGHT, position: PAGE_WIDTH }],
              children: [
                run(report.details.organisation || "See Through", { size: 16, color: MUTED }),
                new TextRun({ children: ["\tPage ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES_IN_SECTION], size: 16, color: MUTED, font: FONT }),
              ],
            })],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(document);
  return native ? embedNativeCharts(blob, charts) : blob;
}

export function downloadDocx(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
