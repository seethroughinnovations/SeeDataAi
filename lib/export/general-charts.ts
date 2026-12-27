import type { ReportChart } from "@/lib/types";

export const GENERAL_PALETTE = ["245789", "087F79", "C16A23", "7654A3", "B34464", "3980A5", "667839"];
export const AGREEMENT_PALETTE = ["A43840", "E99559", "D3DCE3", "57B4A6", "096963"];

export function isGeneralChart(chart: ReportChart) {
  return ["hbar", "stackedbar", "groupedhbar", "histogram", "scatter", "heatmap", "generalbar", "generalgrouped", "pie"].includes(chart.type.toLowerCase());
}

/** Display dimensions in CSS pixels at 96 dpi, shared by Word and the preview. */
export function generalChartSize(chart: ReportChart) {
  const type = chart.type.toLowerCase();
  const horizontal = ["hbar", "groupedhbar", "stackedbar"].includes(type);
  const rows = chart.labels.length;
  const bars = type === "groupedhbar" ? Math.max(1, chart.series?.length ?? 1) : 1;
  const legend = (chart.series?.length ?? 0) > 1 ? 48 : 0;
  const height = type === "pie" ? 360 : horizontal ? Math.max(200, Math.min(530, 90 + legend + rows * (22 + 18 * bars))) : 340;
  return { width: 604, height };
}

export function generalSeriesColors(chart: ReportChart, count: number) {
  const type = chart.type.toLowerCase();
  const agreement = type === "stackedbar" && /agreement/i.test(chart.title) && count === 5;
  if (agreement) return AGREEMENT_PALETTE;
  return Array.from({ length: count }, (_, i) => GENERAL_PALETTE[i % GENERAL_PALETTE.length]);

}

const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fill = (color: string) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
const textStyle = (size: number, color = "435B6E", bold = false) =>
  `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size}" b="${bold ? 1 : 0}">${fill(color)}<a:latin typeface="Arial"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;
const strLit = (items: string[]) => `<c:strLit><c:ptCount val="${items.length}"/>${items.map((item, i) => `<c:pt idx="${i}"><c:v>${esc(item)}</c:v></c:pt>`).join("")}</c:strLit>`;
const numLit = (items: number[], format = "General") => `<c:numLit><c:formatCode>${format}</c:formatCode><c:ptCount val="${items.length}"/>${items.map((item, i) => `<c:pt idx="${i}"><c:v>${Number.isFinite(item) ? item : 0}</c:v></c:pt>`).join("")}</c:numLit>`;

function seriesOf(chart: ReportChart) {
  if (chart.series?.length) return chart.series;
  return [{ name: chart.metricLabel || "Value", values: chart.values, errors: chart.errors }];
}

function errorBars(errors?: number[]) {
  if (!errors?.some(value => value && Number.isFinite(value))) return "";
  const values = errors.map(value => Math.abs(Number.isFinite(value) ? value : 0));
  return `<c:errBars><c:errBarType val="both"/><c:errValType val="cust"/><c:noEndCap val="0"/><c:plus>${numLit(values)}</c:plus><c:minus>${numLit(values)}</c:minus><c:spPr><a:ln w="12700">${fill("000000")}</a:ln></c:spPr></c:errBars>`;
}

function axisTitle(value: string, vertical: boolean) {
  if (!value) return "";
  return `<c:title><c:tx><c:rich><a:bodyPr${vertical ? ' rot="-5400000" vert="horz"' : ""}/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900">${fill("435B6E")}<a:latin typeface="Arial"/></a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="900">${fill("435B6E")}<a:latin typeface="Arial"/></a:rPr><a:t>${esc(value)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
}

/**
 * Report charts keep percentages on a 0–100 scale. A quoted "%" is meant to be
 * literal, but some Word and online chart viewers still treat it as "multiply
 * by 100", so 60 is drawn as 6000% and the axis runs to 10000%. Store fractions
 * and use a real percent format so 60 displays as 60% on a 0%–100% axis.
 */
const PERCENT_AXIS_FORMAT = "0%";
const PERCENT_LABEL_FORMAT = "0.0%";

function asChartFraction(value: number) {
  return Number.isFinite(value) ? value / 100 : 0;
}

function valueAxis(options: { id: number; cross: number; position: "l" | "b"; min: number; max?: number; title: string; percent?: boolean; grid?: boolean; format?: string; unit?: number }) {
  return `<c:valAx><c:axId val="${options.id}"/><c:scaling><c:orientation val="minMax"/>${options.max !== undefined ? `<c:max val="${options.max}"/>` : ""}<c:min val="${options.min}"/></c:scaling><c:delete val="0"/><c:axPos val="${options.position}"/>${options.grid === false ? "" : `<c:majorGridlines><c:spPr><a:ln w="6350">${fill("DCE5ED")}</a:ln></c:spPr></c:majorGridlines>`}${axisTitle(options.title, options.position === "l")}<c:numFmt formatCode="${options.format || (options.percent ? PERCENT_AXIS_FORMAT : "General")}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${textStyle(900)}<c:crossAx val="${options.cross}"/><c:crosses val="autoZero"/><c:crossBetween val="${options.position === "b" ? "midCat" : "between"}"/>${options.unit ? `<c:majorUnit val="${options.unit}"/>` : ""}</c:valAx>`;
}

function categoryAxis(options: { position: "l" | "b"; reverse?: boolean; title: string; rotate?: boolean }) {
  return `<c:catAx><c:axId val="111111"/><c:scaling><c:orientation val="${options.reverse ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/><c:axPos val="${options.position}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${axisTitle(options.title, options.position === "l")}<c:spPr><a:ln w="9525">${fill("808080")}</a:ln></c:spPr>${options.rotate ? textStyle(900).replace("<a:bodyPr/>", '<a:bodyPr rot="-2700000" vert="horz"/>') : textStyle(900)}<c:crossAx val="222222"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
}

function labels(format: string) {
  return `<c:dLbls><c:numFmt formatCode="${format}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${textStyle(900, "000000", true)}<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`;
}

function luminance(color: string) {
  const value = parseInt(color, 16);
  return ((value >> 16) & 255) * 0.299 + ((value >> 8) & 255) * 0.587 + (value & 255) * 0.114;
}

/** A segment narrower than this share of the bar cannot hold a centred percentage label. */
const NARROW_SEGMENT = 3.5;

/**
 * Percentage labels centred in each stacked segment, with text that contrasts with the segment.
 * A narrow segment at either end of the bar keeps its label inside the bar, so the label is not cut off.
 * Zero segments have no label.
 */
function stackedLabels(values: number[], color: string, seriesIndex: number, allSeries: { values: number[] }[]) {
  const textColor = luminance(color) < 140 ? "FFFFFF" : "000000";
  const format = PERCENT_LABEL_FORMAT;
  const flags = `<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>`;
  const position = (i: number, value: number) => {
    const row = allSeries.map(item => Math.max(0, item.values[i] ?? 0));
    const total = row.reduce((sum, item) => sum + item, 0) || 1;
    if ((value / total) * 100 >= NARROW_SEGMENT) return "ctr";
    const before = row.slice(0, seriesIndex).some(item => item > 0);
    const after = row.slice(seriesIndex + 1).some(item => item > 0);
    if (!after) return "inEnd";
    if (!before) return "inBase";
    return "ctr";
  };
  const points = values.map((value, i) => {
    if (!(value > 0)) return `<c:dLbl><c:idx val="${i}"/><c:delete val="1"/></c:dLbl>`;
    const pos = position(i, value);
    const overflow = pos !== "ctr";
    const shape = overflow ? `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln>` : "<a:noFill/><a:ln><a:noFill/></a:ln>";
    return `<c:dLbl><c:idx val="${i}"/><c:numFmt formatCode="${format}" sourceLinked="0"/><c:spPr>${shape}</c:spPr>${textStyle(850, textColor, true)}<c:dLblPos val="${pos}"/>${flags}</c:dLbl>`;
  }).join("");
  return `<c:dLbls>${points}<c:numFmt formatCode="${format}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${textStyle(850, textColor, true)}<c:dLblPos val="ctr"/>${flags}</c:dLbls>`;
}

function niceMax(value: number) {
  if (value <= 0) return 1;
  const exp = Math.floor(Math.log10(value));
  const magnitude = 10 ** exp;
  const scaled = value / magnitude;
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return nice * magnitude;
}

/** DrawingML for the chart types used by the General survey report. */
export function generalChartPlot(chart: ReportChart): { body: string; legend: string | null } | null {
  const type = chart.type.toLowerCase();
  if (!isGeneralChart(chart) || type === "heatmap") return null;
  const series = seriesOf(chart);
  const percent = /%|percent/i.test(chart.metricLabel);
  const colors = generalSeriesColors(chart, Math.max(series.length, 1));

  if (type === "pie") {
    const plotted = percent ? chart.values.map(asChartFraction) : chart.values;
    const points = chart.values.map((_, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr>${fill(GENERAL_PALETTE[i % GENERAL_PALETTE.length])}<a:ln w="19050">${fill("FFFFFF")}</a:ln></c:spPr></c:dPt>`).join("");
    const ser = `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>${esc(chart.metricLabel || "Value")}</c:v></c:tx>${points}<c:dLbls><c:numFmt formatCode="${percent ? "0.0%" : "0.0"}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${textStyle(900, "000000", true)}<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/></c:dLbls><c:cat>${strLit(chart.labels)}</c:cat><c:val>${numLit(plotted, percent ? PERCENT_LABEL_FORMAT : "General")}</c:val></c:ser>`;
    return { body: `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`, legend: "r" };
  }

  if (type === "scatter") {
    const points = chart.labels.map((label, i) => ({ x: Number(label), y: chart.values[i] })).filter(point => Number.isFinite(point.x) && Number.isFinite(point.y));
    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);
    const xMin = xs.length ? Math.min(0, ...xs) : 0;
    const yMin = ys.length ? Math.min(0, ...ys) : 0;
    const ser = `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>${esc(chart.metricLabel || chart.title)}</c:v></c:tx><c:spPr><a:ln><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>${fill(GENERAL_PALETTE[0])}<a:ln w="6350">${fill("FFFFFF")}</a:ln></c:spPr></c:marker><c:xVal>${numLit(xs)}</c:xVal><c:yVal>${numLit(ys)}</c:yVal><c:smooth val="0"/></c:ser>`;
    const xTitle = chart.subtitle.split("|")[0]?.replace(/^x:\s*/i, "") || "";
    return {
      body: `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${ser}<c:axId val="111111"/><c:axId val="222222"/></c:scatterChart>`
        + `<c:valAx><c:axId val="111111"/><c:scaling><c:orientation val="minMax"/><c:min val="${xMin}"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorGridlines><c:spPr><a:ln w="6350">${fill("DCE5ED")}</a:ln></c:spPr></c:majorGridlines>${axisTitle(xTitle, false)}<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${textStyle(900)}<c:crossAx val="222222"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>`
        + valueAxis({ id: 222222, cross: 111111, position: "l", min: yMin, title: chart.metricLabel }),
      legend: null,
    };
  }

  const horizontal = type === "hbar" || type === "stackedbar" || type === "groupedhbar";
  const stacked = type === "stackedbar";
  const percentChart = stacked || percent;
  const categories = chart.labels;
  const categoryXml = `<c:cat>${strLit(categories)}</c:cat>`;
  const sers = series.map((item, i) => {
    const color = series.length > 1 ? colors[i] : GENERAL_PALETTE[0];
    const points = series.length === 1 && type !== "histogram"
      ? item.values.map((_, j) => `<c:dPt><c:idx val="${j}"/><c:spPr>${fill(GENERAL_PALETTE[j % GENERAL_PALETTE.length])}</c:spPr></c:dPt>`).join("")
      : "";
    const hasErrors = item.errors?.some(value => value && Number.isFinite(value));
    const dataLabels = stacked
      ? stackedLabels(item.values, color, i, series)
      : series.length > 1 || hasErrors ? "" : labels(percentChart ? PERCENT_LABEL_FORMAT : type === "histogram" || type === "generalbar" ? "0" : "0.0");
    const outline = stacked ? `<a:ln w="6350">${fill("435B6E")}</a:ln>` : "";
    const plotted = percentChart ? item.values.map(asChartFraction) : item.values;
    const errors = percentChart ? item.errors?.map(asChartFraction) : item.errors;
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(item.name)}</c:v></c:tx><c:spPr>${fill(color)}${outline}</c:spPr><c:invertIfNegative val="0"/>${points}${dataLabels}${errorBars(errors)}${categoryXml}<c:val>${numLit(plotted, percentChart ? PERCENT_LABEL_FORMAT : "General")}</c:val></c:ser>`;
  }).join("");

  const values = series.flatMap(item => item.values.map((value, i) => value + Math.abs(item.errors?.[i] || 0)));
  const maxValue = stacked || (percent && Math.max(0, ...values) <= 100) ? 100 : niceMax(Math.max(0, ...values) * 1.12);
  // Percentage charts store fractions, so a 0–100 axis is written as 0–1 and formatted as 0%–100%.
  const axisMax = percentChart ? maxValue / 100 : maxValue;
  const grouping = stacked ? "stacked" : "clustered";
  const overlap = stacked ? 100 : series.length > 1 ? -8 : 0;
  const histogramUnit = type === "histogram" && maxValue <= 20 ? 1 : undefined;
  const body = `<c:barChart><c:barDir val="${horizontal ? "bar" : "col"}"/><c:grouping val="${grouping}"/><c:varyColors val="0"/>${sers}<c:gapWidth val="${type === "histogram" ? 0 : series.length > 1 ? 90 : 110}"/><c:overlap val="${overlap}"/><c:axId val="111111"/><c:axId val="222222"/></c:barChart>`
    + categoryAxis({ position: horizontal ? "l" : "b", reverse: horizontal, title: horizontal ? "" : type === "histogram" ? chart.title.replace(/: distribution$/, "") : "", rotate: !horizontal && (categories.length > 5 || categories.some(label => label.length > 14)) })
    + valueAxis({ id: 222222, cross: 111111, position: horizontal ? "b" : "l", min: 0, max: axisMax, title: chart.metricLabel, percent: percentChart, format: type === "histogram" ? "0" : percentChart ? PERCENT_AXIS_FORMAT : undefined, unit: percentChart && maxValue === 100 ? 0.2 : histogramUnit });
  return { body, legend: series.length > 1 ? (horizontal ? "b" : "t") : null };
}
