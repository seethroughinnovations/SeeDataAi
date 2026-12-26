import type { ReportChart } from "@/lib/types";
import { axisDomain, renderReportChartPng, seriesOf } from "@/lib/export/chart-image";
import { generalChartPlot, generalChartSize, isGeneralChart } from "@/lib/export/general-charts";

/**
 * Native (editable) Word charts. The `docx` library cannot emit chart parts, so
 * paragraphs carrying a placeholder token are swapped for real DrawingML charts
 * after the package has been generated.
 */

const SHADES = ["1B4F72", "4F81A8", "8FB3D0", "BCD3E4", "2F6690", "6C9BBE", "A9C6DC"];
const INK = "1B2838";
const MUTED = "5C6B7A";
const GRID = "E1E8F0";
const EMU_W = 5760000; // 16 cm
const EMU_H = 3240000; // 9 cm

export const chartToken = (index: number) => `CHARTPLACEHOLDER${index}X`;

const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fill = (color: string) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
const text = (size: number, color: string, bold = false, font = "Calibri") =>
  `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size}" b="${bold ? 1 : 0}">${fill(color)}<a:latin typeface="${font}"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;

const strLit = (items: string[]) =>
  `<c:strLit><c:ptCount val="${items.length}"/>${items.map((item, i) => `<c:pt idx="${i}"><c:v>${esc(item)}</c:v></c:pt>`).join("")}</c:strLit>`;
const numLit = (items: number[]) =>
  `<c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="${items.length}"/>${items.map((item, i) => `<c:pt idx="${i}"><c:v>${Number.isFinite(item) ? item : 0}</c:v></c:pt>`).join("")}</c:numLit>`;

function dataLabels(position: string | null, color = INK) {
  return `<c:dLbls><c:numFmt formatCode="General" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${text(900, color, true)}${position ? `<c:dLblPos val="${position}"/>` : ""}<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`;
}

function errorBars(errors?: number[]) {
  if (!errors?.some(value => value && Number.isFinite(value))) return "";
  const values = errors.map(value => Math.abs(Number.isFinite(value) ? value : 0));
  return `<c:errBars><c:errBarType val="both"/><c:errValType val="cust"/><c:noEndCap val="0"/><c:plus>${numLit(values)}</c:plus><c:minus>${numLit(values)}</c:minus><c:spPr><a:ln w="12700">${fill(INK)}</a:ln></c:spPr></c:errBars>`;
}

function axes(chart: ReportChart, series: ReturnType<typeof seriesOf>, rotate: boolean) {
  const { min, max, ticks } = axisDomain(chart, series);
  const unit = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 0;
  const title = chart.metricLabel && chart.metricLabel.length <= 40
    ? `<c:title><c:tx><c:rich><a:bodyPr rot="-5400000" vert="horz"/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900" b="0">${fill(MUTED)}</a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="900" b="0">${fill(MUTED)}</a:rPr><a:t>${esc(chart.metricLabel)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`
    : "";
  const line = `<c:spPr><a:ln w="9525">${fill("8AA0B4")}</a:ln></c:spPr>`;
  return `<c:catAx><c:axId val="111111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${line}<c:txPr><a:bodyPr rot="${rotate ? -2700000 : 0}" vert="horz"/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900">${fill(MUTED)}</a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr><c:crossAx val="222222"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`
    + `<c:valAx><c:axId val="222222"/><c:scaling><c:orientation val="minMax"/><c:max val="${max}"/><c:min val="${min}"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350">${fill(GRID)}</a:ln></c:spPr></c:majorGridlines>${title}<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${text(900, MUTED)}<c:crossAx val="111111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/>${unit ? `<c:majorUnit val="${unit}"/>` : ""}</c:valAx>`;
}

function plot(chart: ReportChart) {
  const type = chart.type.toLowerCase();
  const series = seriesOf(chart);
  const multi = series.length > 1;
  const cat = `<c:cat>${strLit(chart.labels)}</c:cat>`;

  if (type === "pie" || type === "doughnut") {
    const points = chart.values.map((_, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr>${fill(SHADES[i % SHADES.length])}<a:ln w="19050">${fill("FFFFFF")}</a:ln></c:spPr></c:dPt>`).join("");
    const ser = `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>${esc(chart.metricLabel || "Value")}</c:v></c:tx>${points}<c:dLbls><c:numFmt formatCode="0%" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${text(900, "FFFFFF", true)}<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/></c:dLbls>${cat}<c:val>${numLit(chart.values)}</c:val></c:ser>`;
    const body = type === "pie"
      ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`
      : `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`;
    return { body, legend: "r" };
  }

  const rotate = chart.labels.length > 5 || chart.labels.some(label => label.length > 16);
  if (type === "line") {
    const sers = series.map((item, i) => {
      const color = SHADES[i % SHADES.length];
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(item.name)}</c:v></c:tx><c:spPr><a:ln w="28575" cap="rnd">${fill(color)}<a:round/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>${fill("FFFFFF")}<a:ln w="19050">${fill(color)}</a:ln></c:spPr></c:marker>${dataLabels("t")}${errorBars(item.errors)}${cat}<c:val>${numLit(item.values)}</c:val><c:smooth val="0"/></c:ser>`;
    }).join("");
    return { body: `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers}<c:marker val="1"/><c:axId val="111111"/><c:axId val="222222"/></c:lineChart>${axes(chart, series, rotate)}`, legend: multi ? "t" : null };
  }

  const sers = series.map((item, i) => {
    const color = SHADES[i % SHADES.length];
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(item.name)}</c:v></c:tx><c:spPr>${fill(color)}</c:spPr><c:invertIfNegative val="0"/>${dataLabels("outEnd")}${errorBars(item.errors)}${cat}<c:val>${numLit(item.values)}</c:val></c:ser>`;
  }).join("");
  return { body: `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${sers}<c:gapWidth val="${multi ? 80 : 110}"/><c:overlap val="${multi ? -8 : 0}"/><c:axId val="111111"/><c:axId val="222222"/></c:barChart>${axes(chart, series, rotate)}`, legend: multi ? "t" : null };
}

function chartXml(chart: ReportChart) {
  const general = generalChartPlot(chart);
  const { body, legend } = general ?? plot(chart);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>${body}<c:spPr><a:noFill/></c:spPr></c:plotArea>${legend ? `<c:legend><c:legendPos val="${legend}"/><c:overlay val="0"/>${text(900, general ? "435B6E" : INK, false, general ? "Arial" : "Calibri")}</c:legend>` : ""}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr>${fill("FFFFFF")}<a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr><a:latin typeface="${general ? "Arial" : "Calibri"}"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr></c:chartSpace>`;
}

function drawing(rid: string, id: number, name: string, description: string, chart: ReportChart) {
  const size = isGeneralChart(chart) ? generalChartSize(chart) : null;
  const width = size ? size.width * 9525 : EMU_W;
  const height = size ? size.height * 9525 : EMU_H;
  return `<w:p><w:pPr><w:keepNext/><w:spacing w:before="120" w:after="40"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${width}" cy="${height}"/><wp:docPr id="${id}" name="${esc(name)}" descr="${esc(description)}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${rid}"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

function imageDrawing(rid: string, id: number, name: string, description: string) {
  return `<w:p><w:pPr><w:keepNext/><w:spacing w:before="120" w:after="40"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${EMU_W}" cy="${EMU_H}"/><wp:docPr id="${id}" name="${esc(name)}" descr="${esc(description)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${esc(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${EMU_W}" cy="${EMU_H}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

/** Replaces each chart placeholder paragraph with an embedded native Word chart. */
export async function embedNativeCharts(blob: Blob, charts: ReportChart[]): Promise<Blob> {
  if (!charts.length) return blob;
  // Loaded on demand so the server render of the workspace does not evaluate JSZip's CommonJS modules.
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  let documentXml = await zip.file("word/document.xml")!.async("string");
  let rels = await zip.file("word/_rels/document.xml.rels")!.async("string");
  let types = await zip.file("[Content_Types].xml")!.async("string");
  let relItems = "";
  let typeItems = "";

  let imageCount = 0;
  for (const [i, chart] of charts.entries()) {
    const n = i + 1;
    const pattern = new RegExp(`<w:p>(?:(?!</w:p>)[\\s\\S])*?${chartToken(n)}[\\s\\S]*?</w:p>`);
    if (chart.type.toLowerCase() === "heatmap" && typeof document !== "undefined") {
      imageCount += 1;
      const rid = `rIdGeneralImage${imageCount}`;
      const png = await renderReportChartPng(chart);
      zip.file(`word/media/general-chart-${imageCount}.png`, png);
      relItems += `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/general-chart-${imageCount}.png"/>`;
      if (!types.includes('Extension="png"')) typeItems += `<Default Extension="png" ContentType="image/png"/>`;
      documentXml = documentXml.replace(pattern, () => imageDrawing(rid, 9500 + n, chart.title, chart.subtitle || chart.title));
      continue;
    }
    const rid = `rIdNativeChart${n}`;
    zip.file(`word/charts/chart${n}.xml`, chartXml(chart));
    relItems += `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart${n}.xml"/>`;
    typeItems += `<Override PartName="/word/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`;
    documentXml = documentXml.replace(pattern, () => drawing(rid, 9000 + n, chart.title, chart.subtitle || chart.title, chart));
  }

  rels = rels.replace("</Relationships>", `${relItems}</Relationships>`);
  types = types.replace("</Types>", `${typeItems}</Types>`);
  zip.file("word/document.xml", documentXml);
  zip.file("word/_rels/document.xml.rels", rels);
  zip.file("[Content_Types].xml", types);
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
