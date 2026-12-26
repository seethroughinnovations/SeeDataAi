import { reportTypes } from "@/lib/types/reports";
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
  UnderlineType,
  VerticalAlign,
  WidthType,
} from "docx";
import { generalChartSize } from "./general-charts";
import { chartToken, embedNativeCharts } from "@/lib/export/docx-charts";
import { renderReportChartPng } from "@/lib/export/chart-image";
import type { GeneralBlock, GeneralReport, ReportChart, ReportTable } from "@/lib/types";
import { readableText, withReadableNames } from "@/lib/reports/display-names";

const NAVY = "183A56";
const ACCENT = "00786F";
const INK = "172B3E";
const MUTED = "495F73";
const LINE = "CFDDE5";
const ALT_FILL = "F1F6FA";
// A4 portrait with 20 mm margins. Word dimensions are in twentieths of a point.
const MARGIN = 1134;
const A4 = { width: 11906, height: 16838 };
const PAGE_WIDTH = A4.width - 2 * MARGIN;
const FONT = "Arial";
const HEADING_FONT = FONT;

/** Shared text sizes, in half-points, and paragraph spacing, in twips. */
const SIZE = {
  title: 48,
  section: 34,
  tableTitle: 24,
  body: 22,
  secondary: 20,
  table: 20,
  caption: 19,
  running: 16,
};
const LINE_HEIGHT = 288;
const BODY_AFTER = 160;

type DocChild = Paragraph | Table | TableOfContents;

const thin = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const tableBorders = { top: { style: BorderStyle.SINGLE, size: 8, color: NAVY }, bottom: { style: BorderStyle.SINGLE, size: 8, color: NAVY }, left: none, right: none, insideHorizontal: thin, insideVertical: none };

function run(text: string, options: { bold?: boolean; italics?: boolean; size?: number; color?: string; font?: string } = {}) {
  return new TextRun({ text: text || " ", bold: options.bold, italics: options.italics, size: options.size ?? SIZE.body, color: options.color ?? INK, font: options.font ?? FONT });
}

function para(text: string, options: { bold?: boolean; italics?: boolean; size?: number; color?: string; after?: number; before?: number; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; bullet?: boolean; keepNext?: boolean } = {}) {
  return new Paragraph({
    spacing: { before: options.before ?? 0, after: options.after ?? BODY_AFTER, line: LINE_HEIGHT },
    widowControl: true,
    alignment: options.align,
    keepNext: options.keepNext,
    ...(options.bullet ? { bullet: { level: 0 } } : {}),
    children: [run(text, options)],
  });
}

function heading(text: string, level: (typeof HeadingLevel)[keyof typeof HeadingLevel] = HeadingLevel.HEADING_1) {
  const prefix = text.match(/^(?:Table )?\d+\.\s+/)?.[0] ?? "";
  return new Paragraph({
    heading: level, keepNext: true, keepLines: true,
    children: [
      ...(prefix ? [new TextRun({ text: prefix, color: ACCENT, font: HEADING_FONT })] : []),
      new TextRun({ text: text.slice(prefix.length), font: HEADING_FONT }),
    ],
  });
}

function labeled(label: string, text: string) {
  return new Paragraph({
    spacing: { before: 80, after: BODY_AFTER, line: LINE_HEIGHT },
    children: [run(label, { bold: true, color: NAVY }), run(` ${text}`)],
  });
}

function cell(text: string, width: number, options: { header?: boolean; alt?: boolean; bold?: boolean; size: number; keepNext?: boolean; numeric?: boolean; compact?: boolean }) {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    shading: { type: ShadingType.CLEAR, fill: options.header ? NAVY : options.bold ? "DCF1ED" : options.alt ? ALT_FILL : "FFFFFF" },
    margins: { top: 85, bottom: 85, left: options.compact ? 50 : 80, right: options.compact ? 50 : 80 },
    children: [new Paragraph({
      alignment: options.numeric ? AlignmentType.RIGHT : AlignmentType.LEFT,
      spacing: { before: 0, after: 0, line: 252 },
      keepNext: options.header || options.keepNext,
      children: [run(text, { bold: options.header || options.bold, size: options.size, color: options.header ? "FFFFFF" : INK })],
    })],
  });
}

/** Width in twips needed to show a word without breaking it. Bold Arial averages about 0.56 em per character. */
function textWidth(text: string, size: number, bold: boolean) {
  const points = size / 2;
  let em = 0;
  for (const char of text) {
    if (/[iljI.,:;'!|]/.test(char)) em += 0.3;
    else if (/[mwMW%@]/.test(char)) em += 0.9;
    else if (/[A-Z]/.test(char)) em += 0.68;
    else if (/\s/.test(char)) em += 0.28;
    else em += 0.53;
  }
  return em * points * 20 * (bold ? 1.06 : 1);
}

function longestWordWidth(text: string, size: number, bold: boolean) {
  const words = text.split(/[\s_/]+/).filter(Boolean);
  return Math.max(0, ...words.map(word => textWidth(word, size, bold)));
}

function columnWidths(table: Pick<ReportTable, "headers" | "rows">, size: number) {
  const columns = Math.max(table.headers.length, 1);
  const padding = (table.headers.length > 8 ? 100 : 160) + 60;
  const minimum = table.headers.map((header, i) => {
    const headerNeed = longestWordWidth(header, size, true);
    const bodyNeed = Math.max(0, ...table.rows.map(row => {
      const value = row[i] ?? "";
      // Keep short row labels and confidence intervals on one line.
      if (i === 0 && value.length <= 24) return textWidth(value, size, false);
      if (/^-?\d[\d.,]*%?\s*(?:to|–)\s*-?\d[\d.,]*%?$/.test(value.trim())) return textWidth(value, size, false);
      return Math.min(longestWordWidth(value, size, false), i === 0 ? textWidth("x".repeat(18), size, false) : Infinity);
    }));
    return Math.ceil(Math.max(headerNeed, bodyNeed) + padding);
  });
  const preferred = table.headers.map((header, i) => {
    const values = [header, ...table.rows.map(row => row[i] ?? "")];
    const longest = Math.max(...values.map(value => textWidth(value, size, false)));
    return Math.max(minimum[i], Math.min(longest + padding, i === 0 ? PAGE_WIDTH * 0.4 : PAGE_WIDTH * 0.22));
  });
  const minimumTotal = minimum.reduce((sum, value) => sum + value, 0);
  if (minimumTotal >= PAGE_WIDTH) {
    return minimum.map(value => Math.floor(value * PAGE_WIDTH / minimumTotal));
  }
  const preferredTotal = preferred.reduce((sum, value) => sum + value, 0);
  if (preferredTotal <= PAGE_WIDTH) {
    const extra = (PAGE_WIDTH - preferredTotal) / columns;
    return preferred.map(value => Math.floor(value + extra));
  }
  const room = PAGE_WIDTH - minimumTotal;
  const demand = preferred.reduce((sum, value, i) => sum + (value - minimum[i]), 0) || 1;
  return preferred.map((value, i) => Math.floor(minimum[i] + room * (value - minimum[i]) / demand));
}

function wordTable(table: Pick<ReportTable, "headers" | "rows">, keepWithSummary = false) {
  const columns = Math.max(table.headers.length, 1);
  const compact = columns > 8;
  const size = compact ? 18 : SIZE.table;
  const numeric = table.headers.map((_, i) => i > 0 && table.rows.every(row =>
    /^(?:[<>≤≥+−-]?\s*\d|—|$)/.test((row[i] ?? "").trim())
  ));
  const widths = columnWidths(table, size);
  const totalRow = (row: string[]) => /^(total|total answered|all respondents|respondents who answered \(base\)|answers in group \(base\)|respondents in group \(base\))$/i.test((row[0] || "").trim());
  return new Table({
    width: { size: PAGE_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: tableBorders,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: table.headers.map((header, i) => cell(header, widths[i], { header: true, size, compact, numeric: numeric[i] })) }),
      ...table.rows.map((row, r) => new TableRow({
        cantSplit: true,
        children: table.headers.map((_, i) => cell(row[i] ?? "", widths[i], { alt: r % 2 === 1, bold: totalRow(row), size, keepNext: (table.rows.length <= 6 && (keepWithSummary || r < table.rows.length - 1)) || r === 0 || r === table.rows.length - 2, compact, numeric: numeric[i] })),
      })),
    ],
  });
}

function heatColor(value: number) {
  const v = Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));
  const shade = Math.round(255 - Math.abs(v) * 170);
  return shade.toString(16).padStart(2, "0").repeat(3).toUpperCase();
}

/** Correlation heat map drawn as a Word table with grayscale cells, so it displays the same in Word, the preview and PDF. */
function heatmapTable(chart: ReportChart) {
  const rows = chart.series?.length ? chart.series : [];
  const columns = chart.labels;
  const firstShare = 2.2;
  const unit = PAGE_WIDTH / (columns.length + firstShare);
  const widths = [Math.floor(unit * firstShare), ...columns.map(() => Math.floor(unit))];
  // Keep a heat map that fits on one page together, so it does not split between pages.
  const keepTogether = rows.length <= 14;
  const heatCell = (text: string, width: number, fill: string, options: { bold?: boolean; color?: string; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; keepNext?: boolean } = {}) => new TableCell({
    width: { size: width, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    shading: { type: ShadingType.CLEAR, fill },
    margins: { top: 100, bottom: 100, left: 80, right: 80 },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 12, color: "FFFFFF" },
      bottom: { style: BorderStyle.SINGLE, size: 12, color: "FFFFFF" },
      left: { style: BorderStyle.SINGLE, size: 12, color: "FFFFFF" },
      right: { style: BorderStyle.SINGLE, size: 12, color: "FFFFFF" },
    },
    children: [new Paragraph({ alignment: options.align ?? AlignmentType.CENTER, keepNext: options.keepNext, spacing: { after: 0, line: LINE_HEIGHT }, children: [run(text, { bold: options.bold, size: SIZE.table, color: options.color ?? INK })] })],
  });
  return new Table({
    width: { size: PAGE_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    alignment: AlignmentType.CENTER,
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: [heatCell("", widths[0], "FFFFFF", { keepNext: keepTogether }), ...columns.map((label, j) => heatCell(label, widths[j + 1], NAVY, { bold: true, color: "FFFFFF", keepNext: keepTogether }))],
      }),
      ...rows.map((row) => new TableRow({
        cantSplit: true,
        children: [
          heatCell(row.name, widths[0], "FFFFFF", { bold: true, align: AlignmentType.RIGHT, keepNext: keepTogether }),
          ...columns.map((_, j) => {
            const value = row.values[j] ?? 0;
            return heatCell(value.toFixed(2), widths[j + 1], heatColor(value), { bold: true, color: Math.abs(value) > 0.55 ? "FFFFFF" : INK, keepNext: keepTogether });
          }),
        ],
      })),
      new TableRow({
        cantSplit: true,
        children: [new TableCell({
          columnSpan: columns.length + 1,
          borders: { top: none, bottom: none, left: none, right: none },
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            keepNext: true,
            spacing: { before: 80, after: 0, line: LINE_HEIGHT },
            children: [-1, -0.5, 0, 0.5, 1].flatMap(value => [
              run("  ■ ", { color: heatColor(value), size: SIZE.caption }),
              run(value > 0 ? `+${value.toFixed(1)}` : value.toFixed(1), { size: SIZE.caption, color: MUTED }),
            ]),
          })],
        })],
      }),
    ],
  });
}

function chartBlock(chart: ReportChart, caption: string, index: number, images: Map<ReportChart, Uint8Array> | null): DocChild[] {
  if (chart.type.toLowerCase() === "heatmap") {
    return [
      heatmapTable(chart),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 80, after: 240, line: LINE_HEIGHT },
        children: [run(caption, { size: SIZE.caption, color: MUTED })],
      }),
    ];
  }
  const data = images?.get(chart);
  const visual = data
    ? new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      spacing: { before: 120, after: 40 },
      children: [new ImageRun({ type: "png", data, transformation: generalChartSize(chart), altText: { name: chart.title, description: chart.subtitle || chart.title, title: chart.title } })],
    })
    : new Paragraph({ keepNext: true, children: [new TextRun({ text: chartToken(index) })] });
  return [
    visual,
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 40, after: 240, line: LINE_HEIGHT },
      children: [run(caption, { size: SIZE.caption, color: MUTED })],
    }),
  ];
}

export function generalCharts(report: GeneralReport): ReportChart[] {
  return report.sections.flatMap(section => section.blocks.flatMap(block => [
    ...(block.chart ? [block.chart] : []),
    ...(block.extraCharts || []).map(extra => extra.chart),
  ]));
}

export function generalDocxName(report: GeneralReport) {
  const slug = readableText(report.details.title).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 80) || "General-Report";
  return `${slug}.docx`;
}

function resultBlock(block: GeneralBlock, chartIndex: () => number, images: Map<ReportChart, Uint8Array> | null): DocChild[] {
  const children: DocChild[] = [
    heading(block.title, HeadingLevel.HEADING_3),
    ...(block.table.description ? [para(block.table.description, { italics: true, size: SIZE.secondary, color: MUTED, after: 100, keepNext: true })] : []),
    wordTable(block.table, true),
    ...block.notes.map((note, index) => para(note, { size: SIZE.body, before: index === 0 ? 120 : 0, after: 80, keepNext: true })),
    para(block.summary, { before: 120, after: 160 }),
  ];
  (block.extraTables || []).forEach((table, index) => {
    children.push(heading(table.title, HeadingLevel.HEADING_3));
    if (table.description) children.push(para(table.description, { italics: true, size: SIZE.secondary, color: MUTED, after: 100, keepNext: true }));
    children.push(wordTable(table));
    if (!block.extraSummaries[index]) children.push(new Paragraph({ spacing: { before: 0, after: 80, line: LINE_HEIGHT }, children: [] }));
    const extra = block.extraSummaries[index];
    if (extra) children.push(labeled(extra.label, extra.text));
  });
  if (!block.extraTables?.length) {
    for (const extra of block.extraSummaries) children.push(labeled(extra.label, extra.text));
  } else {
    for (const extra of block.extraSummaries.slice(block.extraTables.length)) children.push(labeled(extra.label, extra.text));
  }
  for (const text of block.after) children.push(para(text));
  if (block.chart) children.push(...chartBlock(block.chart, block.figure || `Figure. ${block.chart.title}`, chartIndex(), images));
  for (const extra of block.extraCharts || []) {
    children.push(...chartBlock(extra.chart, extra.figure || `Figure. ${extra.chart.title}`, chartIndex(), images));
  }
  return children;
}

export async function buildGeneralDocx(source: GeneralReport, options: { native?: boolean } = {}) {
  const report = withReadableNames(source);
  const native = options.native ?? true;
  const charts = generalCharts(report);
  const images = native ? null : new Map<ReportChart, Uint8Array>();
  if (images) for (const chart of charts) images.set(chart, await renderReportChartPng(chart, { forGeneralReport: true }));
  let chartCounter = 0;
  const chartIndex = () => { chartCounter += 1; return chartCounter; };
  const d = { ...report.details, title: reportTypes.general };

  const children: DocChild[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { before: 0, after: 160, line: 250 },
      children: [run(d.title, { font: HEADING_FONT, bold: true, size: SIZE.title, color: "000000" })],
    }),
    para(`Prepared by ${d.preparedBy} · ${d.preparedDate} · Respondents: ${d.respondents}`, { size: SIZE.secondary, color: MUTED, after: 240 }),
    ...(native ? [
      new Paragraph({ spacing: { before: 120, after: 120, line: LINE_HEIGHT }, keepNext: true, children: [run("Contents", { bold: true, size: SIZE.section, color: NAVY, font: HEADING_FONT })] }),
      new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-1", tabLeader: "none" }),

    ] : []),

    heading("1. Executive summary"),
    para(report.executive.respondents, { after: 80 }),
    ...report.executive.findings.map(finding => para(finding, { bullet: true, after: 80 })),
    para(report.executive.dataQuality, { size: SIZE.secondary, color: MUTED, before: 100, after: 80 }),

    heading("2. Background and method"),
    para(report.background.purpose),
    ...(report.background.methods ? [para(report.background.methods)] : []),
  ];

  for (const section of report.sections) {
    children.push(heading(section.title));
    for (const text of section.intro) children.push(para(text));
    for (const block of section.blocks) children.push(...resultBlock(block, chartIndex, images));
    for (const text of section.outro) children.push(para(text, { bullet: section.number === "11", after: section.number === "11" ? 80 : BODY_AFTER }));
  }

  children.push(
    heading(`${report.sections.length + 3}. Conclusions and recommendations`),
    ...report.conclusions.map((item, i) => para(item, { bullet: true, after: 80, keepNext: i === report.conclusions.length - 1 && report.recommendations.length > 0 })),
    ...(report.recommendations.length ? [heading("Recommended actions", HeadingLevel.HEADING_3)] : []),
    ...report.recommendations.map(item => para(item, { bullet: true, after: 80 })),
    heading("Appendix: questionnaire and variable list"),
    wordTable(report.appendix),
  );

  const h = (size: number, before: number, after: number, border = false) => ({
    run: { font: HEADING_FONT, bold: true, color: NAVY, size },
    paragraph: {
      keepNext: true,
      keepLines: true,
      spacing: { before, after, line: 260 },
      ...(border ? { border: { bottom: { style: BorderStyle.SINGLE, size: 5, color: LINE, space: 5 } } } : {}),
    },
  });
  const page = { size: A4, margin: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN, header: 530, footer: 530 } };

  const document = new Document({
    creator: "See Through",
    title: d.title,
    description: "General survey report",
    features: native ? { updateFields: true } : undefined,
    styles: {
      default: {
        document: {
          run: { font: FONT, size: SIZE.body, color: INK },
          paragraph: { spacing: { line: LINE_HEIGHT, after: BODY_AFTER } },
        },
      },
      paragraphStyles: [
        { id: "Title", name: "Title", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(SIZE.title, 0, 120) },
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(SIZE.section, 360, 140, true) },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(28, 300, 120) },
        { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(SIZE.tableTitle, 240, 80) },
        { id: "Heading4", name: "Heading 4", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(SIZE.body, 160, 80) },
        { id: "Heading5", name: "Heading 5", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(SIZE.body, 160, 80) },
        { id: "Heading6", name: "Heading 6", basedOn: "Normal", next: "Normal", quickFormat: true, ...h(SIZE.body, 160, 80) },
        { id: "Caption", name: "caption", basedOn: "Normal", next: "Normal", run: { font: FONT, italics: true, size: SIZE.caption, color: MUTED } },
        { id: "TOC1", name: "toc 1", basedOn: "Normal", next: "Normal", run: { font: FONT, size: SIZE.body, color: INK }, paragraph: { spacing: { before: 0, after: 80, line: LINE_HEIGHT } } },
        { id: "TOC2", name: "toc 2", basedOn: "Normal", next: "Normal", run: { font: FONT, size: SIZE.body, color: INK }, paragraph: { spacing: { before: 0, after: 80, line: LINE_HEIGHT }, indent: { left: 240 } } },
      ],
      characterStyles: [
        { id: "Hyperlink", name: "Hyperlink", basedOn: "DefaultParagraphFont", run: { color: "000000", underline: { type: UnderlineType.SINGLE, color: "000000" } } },
      ],
    },
    sections: [{
      properties: { page },
      headers: {
        default: new Header({
          children: [new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 6 } },
            tabStops: [{ type: TabStopType.RIGHT, position: PAGE_WIDTH }],
            children: [
              new TextRun({ text: reportTypes.general.toUpperCase(), bold: true, size: SIZE.running, color: ACCENT, characterSpacing: 25, font: FONT }),
              new TextRun({ text: `\t${d.preparedDate}`, size: SIZE.running, color: MUTED, font: FONT }),
            ],
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            tabStops: [{ type: TabStopType.RIGHT, position: PAGE_WIDTH }],
            border: { top: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 8 } },
            children: [run(d.preparedBy, { bold: true, color: NAVY, size: SIZE.running }), new TextRun({ children: ["\tPage ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], size: SIZE.running, color: MUTED, font: FONT })],
          })],
        }),
      },
      children,
    }],
  });

  const blob = await Packer.toBlob(document);
  return native ? embedNativeCharts(blob, charts) : blob;
}

export { downloadDocx } from "@/lib/export/inferential-docx";

/** Word export for the dashboard-style reports in version history. */
export async function buildDashboardDocx(data: import("@/lib/types").ReportData) {
  const children: DocChild[] = [
    heading(data.reportTitle, HeadingLevel.TITLE),
    para(data.subtitle, { color: MUTED }),
    para(data.executiveSummary),
  ];
  if (data.kpis.length) children.push(wordTable({
    headers: ["Measure", "Value", "Change", "Context"],
    rows: data.kpis.map(k => [k.label, k.value, k.delta, k.context]),
  }));
  data.charts.forEach((chart, index) => {
    children.push(heading(chart.title, HeadingLevel.HEADING_2), para(chart.subtitle, { keepNext: true }),
      new Paragraph({ text: chartToken(index + 1) }), para(chart.insight));
  });
  for (const table of data.tables) children.push(heading(table.title, HeadingLevel.HEADING_2),
    para(table.description, { keepNext: true }), wordTable(table));
  if (data.keyFindings.length) children.push(heading("Key findings"));
  for (const item of data.keyFindings) children.push(labeled(item.title, item.detail), para(item.evidence));
  if (data.recommendations.length) children.push(heading("Recommendations"));
  for (const item of data.recommendations) children.push(labeled(item.title, item.action),
    para([item.priority, item.owner, item.expectedImpact].filter(Boolean).join(" · ")));
  const document = new Document({ sections: [{ properties: { page: {
    size: A4, margin: { left: MARGIN, right: MARGIN, top: MARGIN, bottom: MARGIN },
  } }, children }] });
  return embedNativeCharts(await Packer.toBlob(document), data.charts);
}
