import type { ReportChart } from "@/lib/types";

const PALETTE = ["#1B4F72", "#2E86AB", "#E07A3D", "#3D8B6E", "#7B5EA7", "#C44B6A", "#D4A017"];
const INK = "#1B2838";
const MUTED = "#5C6B7A";
const GRID = "#D9E2EC";
const AXIS = "#8AA0B4";
const PLOT = "#F7F9FC";
const CARD = "#FFFFFF";
const FRAME = "#E4EBF3";

export const CHART_PIXELS = { width: 1240, height: 720 };
export const CHART_DISPLAY = { width: 620, height: 360 };

type Series = { name: string; values: number[]; errors?: number[] };

function seriesOf(chart: ReportChart): Series[] {
  if (chart.series?.length) return chart.series;
  return [{ name: chart.metricLabel || "Value", values: chart.values, errors: chart.errors }];
}

function niceNum(value: number, round: boolean) {
  const exp = Math.floor(Math.log10(Math.abs(value) || 1));
  const mag = 10 ** exp;
  const scaled = Math.abs(value) / mag;
  const nice = round
    ? scaled < 1.5 ? 1 : scaled < 3 ? 2 : scaled < 7 ? 5 : 10
    : scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return nice * mag;
}

function ratingLike(chart: ReportChart, values: number[]) {
  const text = `${chart.metricLabel} ${chart.title} ${chart.subtitle || ""}`.toLowerCase();
  const label = chart.metricLabel.trim().toLowerCase();
  if (!values.length || !values.every(value => value >= 0 && value <= 5)) return false;
  if (label === "%" || label === "r" || label === "count" || label === "responses") return false;
  return /rating|score|satisfaction|clarity|likert|recommend/.test(text);
}

function axisDomain(chart: ReportChart, series: Series[]) {
  const values = series.flatMap(item => item.values);
  const metric = `${chart.metricLabel} ${chart.title}`.toLowerCase();
  const correlation = metric.includes("correlation") || chart.metricLabel.trim().toLowerCase() === "r" || (values.every(value => Math.abs(value) <= 1) && values.some(value => value < 0));
  if (correlation) return { min: -1.15, max: 1.15, ticks: [-1, -0.5, 0, 0.5, 1] };
  let min = 0;
  let max = 0;
  for (const item of series) {
    item.values.forEach((value, i) => {
      const err = item.errors?.[i] ?? 0;
      min = Math.min(min, value - err, value);
      max = Math.max(max, value + err, value);
    });
  }
  if (ratingLike(chart, values)) return { min: 0, max: 5.45, ticks: [0, 1, 2, 3, 4, 5] };
  if ((chart.metricLabel.trim() === "%" || metric.includes("percent")) && values.every(value => value >= 0 && value <= 100)) {
    return { min: 0, max: 112, ticks: [0, 20, 40, 60, 80, 100] };
  }
  if (min === max) max = min + 1;
  const rawMin = min < 0 ? min * 1.08 : 0;
  const rawMax = max * 1.08;
  const step = niceNum((rawMax - rawMin) / 4, true);
  const niceMin = Math.floor(rawMin / step) * step;
  const niceMax = Math.ceil(rawMax / step) * step;
  const ticks: number[] = [];
  for (let value = niceMin; value <= niceMax + step / 2; value += step) ticks.push(Number(value.toFixed(6)));
  return { min: niceMin, max: niceMax || 1, ticks };
}

function formatTick(value: number) {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 100) return value.toFixed(0);
  if (abs >= 10) return value.toFixed(1).replace(/\.0$/, "");
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines: string[] = [];
  let current = words[0];
  for (const word of words.slice(1)) {
    const next = `${current} ${word}`;
    if (ctx.measureText(next).width <= maxWidth) current = next;
    else {
      lines.push(current);
      current = word;
    }
  }
  lines.push(current);
  return lines.slice(0, 3);
}

function drawFrame(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.fillStyle = CARD;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = FRAME;
  ctx.lineWidth = 2;
  roundRect(ctx, 8, 8, width - 16, height - 16, 18);
  ctx.stroke();
}

function drawHeading(ctx: CanvasRenderingContext2D, chart: ReportChart, width: number) {
  ctx.fillStyle = INK;
  ctx.font = "600 28px Calibri, Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const titleLines = wrapText(ctx, chart.title || "Chart", width - 72);
  titleLines.forEach((line, i) => ctx.fillText(line, 36, 28 + i * 32));
  const subtitleY = 28 + titleLines.length * 32 + 4;
  if (chart.subtitle) {
    ctx.fillStyle = MUTED;
    ctx.font = "400 18px Calibri, Segoe UI, sans-serif";
    ctx.fillText(chart.subtitle, 36, subtitleY);
  }
  return subtitleY + (chart.subtitle ? 34 : 18);
}

function drawLegend(ctx: CanvasRenderingContext2D, items: { label: string; color: string }[], x: number, y: number, maxWidth: number) {
  ctx.font = "500 16px Calibri, Segoe UI, sans-serif";
  ctx.textBaseline = "middle";
  let cursor = x;
  let row = y;
  for (const item of items) {
    const width = ctx.measureText(item.label).width + 28;
    if (cursor + width > x + maxWidth) {
      cursor = x;
      row += 24;
    }
    ctx.fillStyle = item.color;
    roundRect(ctx, cursor, row - 7, 14, 14, 3);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textAlign = "left";
    ctx.fillText(item.label, cursor + 20, row);
    cursor += width + 16;
  }
  return row + 18;
}

function drawPie(ctx: CanvasRenderingContext2D, chart: ReportChart, top: number, width: number, height: number, doughnut: boolean) {
  const total = chart.values.reduce((sum, value) => sum + Math.max(0, value), 0) || 1;
  const cy = top + (height - top - 40) / 2;
  const radius = Math.min(168, (height - top - 80) / 2);
  const cx = 360;
  let angle = -Math.PI / 2;
  chart.values.forEach((value, i) => {
    const slice = (Math.max(0, value) / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, angle, angle + slice);
    ctx.closePath();
    ctx.fillStyle = PALETTE[i % PALETTE.length];
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.stroke();
    if (slice > 0.25) {
      const mid = angle + slice / 2;
      const lx = cx + Math.cos(mid) * radius * 0.62;
      const ly = cy + Math.sin(mid) * radius * 0.62;
      ctx.fillStyle = "#fff";
      ctx.font = "600 16px Calibri, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.round((value / total) * 100)}%`, lx, ly);
    }
    angle += slice;
  });
  if (doughnut) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.56, 0, Math.PI * 2);
    ctx.fillStyle = CARD;
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = "600 22px Calibri, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(Math.round(total)), cx, cy - 8);
    ctx.fillStyle = MUTED;
    ctx.font = "400 14px Calibri, Segoe UI, sans-serif";
    ctx.fillText(chart.metricLabel || "Total", cx, cy + 16);
  }
  const legendX = 680;
  let legendY = top + 24;
  ctx.textAlign = "left";
  chart.labels.forEach((label, i) => {
    const value = chart.values[i] ?? 0;
    const pct = ((Math.max(0, value) / total) * 100).toFixed(1).replace(/\.0$/, "");
    ctx.fillStyle = PALETTE[i % PALETTE.length];
    roundRect(ctx, legendX, legendY, 16, 16, 4);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = "500 18px Calibri, Segoe UI, sans-serif";
    ctx.textBaseline = "top";
    const lines = wrapText(ctx, `${label}  ${formatTick(value)} (${pct}%)`, width - legendX - 40);
    lines.forEach((line, n) => ctx.fillText(line, legendX + 26, legendY + n * 22));
    legendY += Math.max(28, lines.length * 22 + 10);
  });
}

function drawCartesian(ctx: CanvasRenderingContext2D, chart: ReportChart, top: number, width: number, height: number, kind: "bar" | "grouped" | "line") {
  const series = seriesOf(chart);
  const grouped = kind === "grouped" || series.length > 1;
  const { min: yMin, max: yMax, ticks } = axisDomain(chart, series);
  const left = 88;
  const right = width - 40;
  const legendNeeded = grouped || series.length > 1;
  const bottom = height - (chart.labels.some(label => label.length > 12) || chart.labels.length > 5 ? 128 : 86);
  const plotTop = legendNeeded ? drawLegend(ctx, series.map((item, i) => ({ label: item.name, color: PALETTE[i % PALETTE.length] })), left, top + 8, right - left) + 8 : top + 8;
  ctx.fillStyle = PLOT;
  roundRect(ctx, left, plotTop, right - left, bottom - plotTop, 10);
  ctx.fill();

  ctx.font = "400 15px Calibri, Segoe UI, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const value of ticks) {
    const y = bottom - ((value - yMin) / (yMax - yMin)) * (bottom - plotTop);
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.fillStyle = MUTED;
    ctx.fillText(formatTick(value), left - 10, y);
  }

  const zeroY = bottom - ((0 - yMin) / (yMax - yMin)) * (bottom - plotTop);
  ctx.strokeStyle = AXIS;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(left, zeroY);
  ctx.lineTo(right, zeroY);
  ctx.stroke();

  const categories = Math.max(chart.labels.length, 1);
  const slot = (right - left) / categories;
  const groupWidth = slot * 0.68;
  const barWidth = grouped ? Math.max(10, groupWidth / series.length - 6) : Math.min(categories === 1 ? 120 : categories <= 3 ? 78 : 64, slot * (categories <= 3 ? 0.28 : 0.46));

  const yOf = (value: number) => bottom - ((value - yMin) / (yMax - yMin)) * (bottom - plotTop);

  if (kind === "line") {
    series.forEach((item, s) => {
      ctx.strokeStyle = PALETTE[s % PALETTE.length];
      ctx.lineWidth = 3;
      ctx.beginPath();
      item.values.forEach((value, i) => {
        const x = left + slot * i + slot / 2;
        const y = yOf(value);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      item.values.forEach((value, i) => {
        const x = left + slot * i + slot / 2;
        const y = yOf(value);
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = PALETTE[s % PALETTE.length];
        ctx.lineWidth = 3;
        ctx.stroke();
      });
    });
  } else {
    chart.labels.forEach((_, i) => {
      const groupStart = left + slot * i + (slot - (grouped ? series.length * (barWidth + 6) - 6 : barWidth)) / 2;
      series.forEach((item, s) => {
        const value = item.values[i] ?? 0;
        const x = grouped ? groupStart + s * (barWidth + 6) : groupStart;
        const y = yOf(Math.max(value, 0));
        const h = Math.abs(yOf(value) - zeroY);
        const barTop = value >= 0 ? yOf(value) : zeroY;
        ctx.fillStyle = PALETTE[(grouped ? s : i) % PALETTE.length];
        const radius = Math.min(8, barWidth / 2, Math.max(h, 1) / 2);
        if (Math.abs(value) < 1e-9) {
          roundRect(ctx, x, zeroY - 5, barWidth, 5, 2);
          ctx.fill();
        } else if (value > 0) {
          ctx.beginPath();
          ctx.moveTo(x, barTop + h);
          ctx.lineTo(x, barTop + radius);
          ctx.quadraticCurveTo(x, barTop, x + radius, barTop);
          ctx.lineTo(x + barWidth - radius, barTop);
          ctx.quadraticCurveTo(x + barWidth, barTop, x + barWidth, barTop + radius);
          ctx.lineTo(x + barWidth, barTop + h);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(x, barTop);
          ctx.lineTo(x, barTop + h - radius);
          ctx.quadraticCurveTo(x, barTop + h, x + radius, barTop + h);
          ctx.lineTo(x + barWidth - radius, barTop + h);
          ctx.quadraticCurveTo(x + barWidth, barTop + h, x + barWidth, barTop + h - radius);
          ctx.lineTo(x + barWidth, barTop);
          ctx.closePath();
          ctx.fill();
        }

        const err = item.errors?.[i];
        if (err && Number.isFinite(err)) {
          const cx = x + barWidth / 2;
          const y1 = yOf(value + err);
          const y2 = yOf(value - err);
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx, y1);
          ctx.lineTo(cx, y2);
          ctx.moveTo(cx - 7, y1);
          ctx.lineTo(cx + 7, y1);
          ctx.moveTo(cx - 7, y2);
          ctx.lineTo(cx + 7, y2);
          ctx.stroke();
        }

        ctx.fillStyle = INK;
        ctx.font = "600 14px Calibri, Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = value >= 0 ? "bottom" : "top";
        const labelY = Math.abs(value) < 1e-9 ? zeroY - 12 : value > 0 ? Math.min(barTop, yOf(value + (err || 0))) - 6 : Math.max(barTop + h, yOf(value - (err || 0))) + 6;
        ctx.fillText(formatTick(value), x + barWidth / 2, labelY);
      });
    });
  }

  ctx.fillStyle = MUTED;
  ctx.font = "400 15px Calibri, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const rotate = chart.labels.length > 1 && (chart.labels.length > 5 || chart.labels.some(label => label.length > 16));
  chart.labels.forEach((label, i) => {
    const x = left + slot * i + slot / 2;
    const y = bottom + 12;
    if (rotate) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-Math.PI / 6);
      ctx.textAlign = "right";
      ctx.fillText(label.length > 34 ? `${label.slice(0, 33)}…` : label, 0, 0);
      ctx.restore();
    } else {
      const lines = wrapText(ctx, label, slot - 8);
      lines.forEach((line, n) => ctx.fillText(line, x, y + n * 18));
    }
  });

  const axisTitle = chart.metricLabel && !(chart.metricLabel.length > 18 && chart.title.toLowerCase().includes(chart.metricLabel.toLowerCase()))
    ? chart.metricLabel
    : "";
  if (axisTitle) {
    ctx.save();
    ctx.translate(28, (plotTop + bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = MUTED;
    ctx.font = "500 16px Calibri, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(axisTitle.length > 42 ? `${axisTitle.slice(0, 40)}…` : axisTitle, 0, 0);
    ctx.restore();
  }
}

export function renderReportChartCanvas(chart: ReportChart) {
  const canvas = document.createElement("canvas");
  canvas.width = CHART_PIXELS.width;
  canvas.height = CHART_PIXELS.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not draw the report chart.");
  ctx.imageSmoothingEnabled = true;
  drawFrame(ctx, canvas.width, canvas.height);
  const top = drawHeading(ctx, chart, canvas.width);
  const type = chart.type.toLowerCase();
  if (type === "doughnut" || type === "pie") drawPie(ctx, chart, top, canvas.width, canvas.height, type === "doughnut");
  else if (type === "line") drawCartesian(ctx, chart, top, canvas.width, canvas.height, "line");
  else if (type === "groupedbar" || chart.series?.length) drawCartesian(ctx, chart, top, canvas.width, canvas.height, "grouped");
  else drawCartesian(ctx, chart, top, canvas.width, canvas.height, "bar");
  return canvas;
}

export async function renderReportChartPng(chart: ReportChart) {
  const canvas = renderReportChartCanvas(chart);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(value => value ? resolve(value) : reject(new Error("Could not export the report chart.")), "image/png");
  });
  return new Uint8Array(await blob.arrayBuffer());
}
