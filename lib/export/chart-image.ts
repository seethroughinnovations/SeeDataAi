import type { ReportChart } from "@/lib/types";
import { GENERAL_PALETTE, generalSeriesColors } from "@/lib/export/general-charts";

const PALETTE = ["#1B4F72", "#4F81A8", "#8FB3D0", "#BCD3E4", "#2F6690", "#6C9BBE", "#A9C6DC"];
const INK = "#1B2838";
const MUTED = "#5C6B7A";
const GRID = "#D9E2EC";
const AXIS = "#8AA0B4";
const PLOT = "#F7F9FC";
const CARD = "#FFFFFF";
const FRAME = "#E4EBF3";

export const CHART_PIXELS = { width: 1240, height: 720 };
export const CHART_DISPLAY = { width: 620, height: 360 };

export type Series = { name: string; values: number[]; errors?: number[] };

export function seriesOf(chart: ReportChart): Series[] {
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

export function axisDomain(chart: ReportChart, series: Series[]) {
  const values = series.flatMap(item => item.values);
  const metric = `${chart.metricLabel} ${chart.title}`.toLowerCase();
  const correlation = metric.includes("correlation") || chart.metricLabel.trim().toLowerCase() === "r" || (values.every(value => Math.abs(value) <= 1) && values.some(value => value < 0));
  if (correlation) return { min: -1.15, max: 1.15, ticks: [-1, -0.5, 0, 0.5, 1] };
  let min = 0;
  let max = 0;
  // General report column charts start at zero, as their captions state, even when a confidence interval reaches below zero.
  const fromZero = ["generalbar", "generalgrouped", "histogram"].includes(chart.type.toLowerCase());
  for (const item of series) {
    item.values.forEach((value, i) => {
      const err = item.errors?.[i] ?? 0;
      if (!fromZero) min = Math.min(min, value - err, value);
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

function drawFrame(ctx: CanvasRenderingContext2D, width: number, height: number, grayscale = false) {
  ctx.fillStyle = CARD;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = grayscale ? "#D9D9D9" : FRAME;
  ctx.lineWidth = 2;
  roundRect(ctx, 8, 8, width - 16, height - 16, 18);
  ctx.stroke();
}

function drawHeading(ctx: CanvasRenderingContext2D, chart: ReportChart, width: number, grayscale = false) {
  ctx.fillStyle = grayscale ? "#000000" : INK;
  ctx.font = "600 28px Calibri, Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const titleLines = wrapText(ctx, chart.title || "Chart", width - 72);
  titleLines.forEach((line, i) => ctx.fillText(line, 36, 28 + i * 32));
  const subtitleY = 28 + titleLines.length * 32 + 4;
  if (chart.subtitle) {
    ctx.fillStyle = grayscale ? "#404040" : MUTED;
    ctx.font = "400 18px Calibri, Segoe UI, sans-serif";
    ctx.fillText(chart.subtitle, 36, subtitleY);
  }
  return subtitleY + (chart.subtitle ? 34 : 18);
}

function drawLegend(ctx: CanvasRenderingContext2D, items: { label: string; color: string }[], x: number, y: number, maxWidth: number, grayscale = false) {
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
    if (grayscale) {
      ctx.strokeStyle = "#404040";
      ctx.lineWidth = 1;
      roundRect(ctx, cursor, row - 7, 14, 14, 3);
      ctx.stroke();
    }
    ctx.fillStyle = grayscale ? "#000000" : INK;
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

function drawCartesian(ctx: CanvasRenderingContext2D, chart: ReportChart, top: number, width: number, height: number, kind: "bar" | "grouped" | "line", grayscale = false) {
  const palette = grayscale ? GENERAL_PALETTE.map(color => `#${color}`) : PALETTE;
  const ink = grayscale ? "#000000" : INK;
  const muted = grayscale ? "#404040" : MUTED;
  const grid = grayscale ? "#D9D9D9" : GRID;
  const axis = grayscale ? "#808080" : AXIS;
  const plot = grayscale ? "#FAFAFA" : PLOT;
  const series = seriesOf(chart);
  const grouped = kind === "grouped" || series.length > 1;
  const { min: yMin, max: yMax, ticks } = axisDomain(chart, series);
  const left = 88;
  const right = width - 40;
  const legendNeeded = grouped || series.length > 1;
  const bottom = height - (chart.labels.some(label => label.length > 12) || chart.labels.length > 5 ? 128 : 86);
  const plotTop = legendNeeded ? drawLegend(ctx, series.map((item, i) => ({ label: item.name, color: palette[i % palette.length] })), left, top + 8, right - left, grayscale) + 8 : top + 8;
  ctx.fillStyle = plot;
  roundRect(ctx, left, plotTop, right - left, bottom - plotTop, 10);
  ctx.fill();

  ctx.font = "400 15px Calibri, Segoe UI, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const value of ticks) {
    const y = bottom - ((value - yMin) / (yMax - yMin)) * (bottom - plotTop);
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.fillStyle = muted;
    ctx.fillText(formatTick(value), left - 10, y);
  }

  const zeroY = bottom - ((0 - yMin) / (yMax - yMin)) * (bottom - plotTop);
  ctx.strokeStyle = axis;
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
      ctx.strokeStyle = palette[s % palette.length];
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
        ctx.strokeStyle = palette[s % palette.length];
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
        ctx.fillStyle = palette[(grouped ? s : i) % palette.length];
        if (grayscale && !grouped) ctx.fillStyle = "#404040";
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
          const y1 = Math.max(plotTop, yOf(value + err));
          const y2 = Math.min(bottom, yOf(value - err));
          ctx.strokeStyle = ink;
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

        ctx.fillStyle = ink;
        ctx.font = "600 14px Calibri, Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = value >= 0 ? "bottom" : "top";
        const labelY = Math.abs(value) < 1e-9 ? zeroY - 12 : value > 0 ? Math.min(barTop, yOf(value + (err || 0))) - 6 : Math.max(barTop + h, yOf(value - (err || 0))) + 6;
        ctx.fillText(formatTick(value), x + barWidth / 2, labelY);
      });
    });
  }

  ctx.fillStyle = muted;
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
    ctx.fillStyle = muted;
    ctx.font = "500 16px Calibri, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(axisTitle.length > 42 ? `${axisTitle.slice(0, 40)}…` : axisTitle, 0, 0);
    ctx.restore();
  }
}

function truncate(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  let value = text;
  while (value.length > 1 && ctx.measureText(`${value}…`).width > width) value = value.slice(0, -1);
  return `${value}…`;
}

function generalColors(chart: ReportChart, count: number) {
  return generalSeriesColors(chart, count).map(color => `#${color}`);
}

function drawHorizontal(ctx: CanvasRenderingContext2D, chart: ReportChart, top: number, width: number, height: number) {
  const type = chart.type.toLowerCase();
  const series = seriesOf(chart);
  const stacked = type === "stackedbar";
  const colors = generalColors(chart, series.length);
  const left = 330;
  const right = width - 90;
  const legend = series.length > 1;
  const legendBottom = legend ? drawLegend(ctx, series.map((item, i) => ({ label: item.name, color: colors[i] })), 36, top + 10, width - 72, true) + 10 : top + 8;
  const bottom = height - 78;
  const count = Math.max(chart.labels.length, 1);
  const slot = (bottom - legendBottom) / count;
  const barHeight = stacked ? Math.min(42, slot * 0.62) : Math.max(4, Math.min(34, (slot * 0.7) / series.length));
  const all = stacked
    ? [100]
    : series.flatMap(item => item.values);
  const percent = stacked || /%|percent/i.test(chart.metricLabel);
  const max = percent && Math.max(...all, 0) <= 100 ? 100 : Math.max(1, ...all) * 1.12;
  const xOf = (value: number) => left + (Math.max(0, value) / max) * (right - left);

  ctx.font = "400 15px Calibri, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const ticks = percent && max === 100 ? [0, 20, 40, 60, 80, 100] : [0, 0.25, 0.5, 0.75, 1].map(part => Number((part * max).toFixed(2)));
  for (const tick of ticks) {
    const x = xOf(tick);
    ctx.strokeStyle = "#D9D9D9";
    ctx.beginPath();
    ctx.moveTo(x, legendBottom);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.fillStyle = "#404040";
    ctx.fillText(`${formatTick(tick)}${percent ? "%" : ""}`, x, bottom + 8);
  }
  ctx.fillStyle = "#404040";
  ctx.font = "500 16px Calibri, Segoe UI, sans-serif";
  ctx.fillText(chart.metricLabel, (left + right) / 2, bottom + 36);

  chart.labels.forEach((label, i) => {
    const center = legendBottom + slot * i + slot / 2;
    ctx.fillStyle = "#000000";
    ctx.font = "500 16px Calibri, Segoe UI, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(truncate(ctx, label, left - 50), left - 14, center);
    if (stacked) {
      const total = series.reduce((sum, item) => sum + Math.max(0, item.values[i] ?? 0), 0) || 1;
      let cursor = left;
      series.forEach((item, s) => {
        const value = Math.max(0, item.values[i] ?? 0);
        const w = (value / total) * (right - left);
        if (w > 0) {
          ctx.fillStyle = colors[s];
          ctx.fillRect(cursor, center - barHeight / 2, w, barHeight);
          ctx.strokeStyle = "#404040";
          ctx.lineWidth = 1;
          ctx.strokeRect(cursor, center - barHeight / 2, w, barHeight);
        }
        const label = `${value.toFixed(1)}%`;
        ctx.font = "600 13px Calibri, Segoe UI, sans-serif";
        if (value > 0) {
          const hex = parseInt(colors[s].replace("#", ""), 16);
          const light = ((hex >> 16) & 255) * 0.299 + ((hex >> 8) & 255) * 0.587 + (hex & 255) * 0.114;
          const textWidth = ctx.measureText(label).width;
          ctx.fillStyle = light < 140 ? "#FFFFFF" : "#000000";
          if (w >= textWidth + 6) {
            ctx.textAlign = "center";
            ctx.fillText(label, cursor + w / 2, center);
          } else {
            // A narrow segment keeps its label inside the bar, on a background in the segment colour.
            const before = series.slice(0, s).some(other => (other.values[i] ?? 0) > 0);
            const after = series.slice(s + 1).some(other => (other.values[i] ?? 0) > 0);
            const boxWidth = textWidth + 4;
            let boxLeft = cursor + w / 2 - boxWidth / 2;
            if (!after) boxLeft = cursor + w - boxWidth - 2;
            else if (!before) boxLeft = cursor + 2;
            boxLeft = Math.max(left, Math.min(boxLeft, right - boxWidth));
            ctx.fillStyle = colors[s];
            ctx.fillRect(boxLeft, center - 9, boxWidth, 18);
            ctx.fillStyle = light < 140 ? "#FFFFFF" : "#000000";
            ctx.textAlign = "center";
            ctx.fillText(label, boxLeft + boxWidth / 2, center);
          }
        }
        cursor += w;
      });
      return;
    }
    const groupHeight = series.length * barHeight;
    series.forEach((item, s) => {
      const value = item.values[i] ?? 0;
      const y = center - groupHeight / 2 + s * barHeight;
      ctx.fillStyle = series.length > 1 ? colors[s] : `#${GENERAL_PALETTE[0]}`;
      ctx.fillRect(left, y + 1, Math.max(0, xOf(value) - left), Math.max(1, barHeight - 2));
      ctx.fillStyle = "#000000";
      ctx.font = "600 13px Calibri, Segoe UI, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`${formatTick(value)}${percent ? "%" : ""}`, xOf(value) + 6, y + barHeight / 2);
    });
  });
  ctx.strokeStyle = "#808080";
  ctx.beginPath();
  ctx.moveTo(left, legendBottom);
  ctx.lineTo(left, bottom);
  ctx.stroke();
}

function drawScatter(ctx: CanvasRenderingContext2D, chart: ReportChart, top: number, width: number, height: number) {
  const points = chart.labels.map((label, i) => ({ x: Number(label), y: chart.values[i] })).filter(point => Number.isFinite(point.x) && Number.isFinite(point.y));
  const left = 100;
  const right = width - 50;
  const bottom = height - 80;
  const plotTop = top + 16;
  const xs = points.map(point => point.x);
  const ys = points.map(point => point.y);
  const xMin = Math.min(0, ...xs), xMax = Math.max(1, ...xs);
  const yMin = Math.min(0, ...ys), yMax = Math.max(1, ...ys);
  const xOf = (value: number) => left + ((value - xMin) / (xMax - xMin || 1)) * (right - left);
  const yOf = (value: number) => bottom - ((value - yMin) / (yMax - yMin || 1)) * (bottom - plotTop);
  ctx.fillStyle = "#FAFAFA";
  ctx.fillRect(left, plotTop, right - left, bottom - plotTop);
  ctx.strokeStyle = "#D9D9D9";
  ctx.fillStyle = "#404040";
  ctx.font = "400 15px Calibri, Segoe UI, sans-serif";
  for (let i = 0; i <= 5; i++) {
    const yValue = yMin + ((yMax - yMin) * i) / 5;
    const y = yOf(yValue);
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    ctx.fillText(formatTick(yValue), left - 10, y);
    const xValue = xMin + ((xMax - xMin) * i) / 5;
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText(formatTick(xValue), xOf(xValue), bottom + 10);
  }
  for (const point of points) {
    ctx.fillStyle = `#${GENERAL_PALETTE[0]}`;
    ctx.beginPath();
    ctx.arc(xOf(point.x), yOf(point.y), 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#404040";
  ctx.textAlign = "center";
  ctx.fillText(chart.subtitle.replace(/^x:\s*/i, "").split("|")[0], (left + right) / 2, bottom + 38);
  ctx.save();
  ctx.translate(30, (plotTop + bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(chart.metricLabel, 0, 0);
  ctx.restore();
}

function heatColor(value: number) {
  const v = Math.max(-1, Math.min(1, value));
  const shade = Math.round(255 - Math.abs(v) * 170);
  return `rgb(${shade},${shade},${shade})`;
}

function drawHeatmap(ctx: CanvasRenderingContext2D, chart: ReportChart, top: number, width: number, height: number) {
  const rows = chart.series || [];
  const n = Math.max(chart.labels.length, 1);
  const left = 300;
  const topGrid = top + 120;
  const size = Math.min((width - left - 60) / n, (height - topGrid - 40) / n, 110);
  ctx.font = "500 15px Calibri, Segoe UI, sans-serif";
  chart.labels.forEach((label, j) => {
    ctx.save();
    ctx.translate(left + j * size + size / 2, topGrid - 10);
    ctx.rotate(-Math.PI / 5);
    ctx.fillStyle = "#000000";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(truncate(ctx, label, 180), 0, 0);
    ctx.restore();
  });
  rows.forEach((row, i) => {
    ctx.fillStyle = "#000000";
    ctx.font = "500 15px Calibri, Segoe UI, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(truncate(ctx, row.name, left - 40), left - 12, topGrid + i * size + size / 2);
    row.values.forEach((value, j) => {
      const x = left + j * size;
      const y = topGrid + i * size;
      ctx.fillStyle = heatColor(value);
      ctx.fillRect(x, y, size - 3, size - 3);
      ctx.fillStyle = Math.abs(value) > 0.55 ? "#FFFFFF" : INK;
      ctx.font = "600 16px Calibri, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(value.toFixed(2), x + (size - 3) / 2, y + (size - 3) / 2);
    });
  });
}

function drawGeneralColumns(ctx: CanvasRenderingContext2D, chart: ReportChart, top: number, width: number, height: number) {
  const copy = { ...chart, type: chart.type === "histogram" ? "bar" : chart.type };
  drawCartesian(ctx, copy, top, width, height, chart.series?.length ? "grouped" : "bar", true);
}

function drawGeneralChart(ctx: CanvasRenderingContext2D, chart: ReportChart, top: number, width: number, height: number) {
  const type = chart.type.toLowerCase();
  if (type === "hbar" || type === "stackedbar" || type === "groupedhbar") drawHorizontal(ctx, chart, top, width, height);
  else if (type === "scatter") drawScatter(ctx, chart, top, width, height);
  else if (type === "heatmap") drawHeatmap(ctx, chart, top, width, height);
  else if (type === "histogram" || type === "generalbar" || type === "generalgrouped") drawGeneralColumns(ctx, chart, top, width, height);
  else return false;
  return true;
}

export function renderReportChartCanvas(chart: ReportChart) {
  const canvas = document.createElement("canvas");
  canvas.width = CHART_PIXELS.width;
  canvas.height = CHART_PIXELS.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not draw the report chart.");
  ctx.imageSmoothingEnabled = true;
  const general = ["hbar", "stackedbar", "groupedhbar", "histogram", "scatter", "heatmap", "generalbar", "generalgrouped"].includes(chart.type.toLowerCase());
  drawFrame(ctx, canvas.width, canvas.height, general);
  const top = drawHeading(ctx, chart, canvas.width, general);
  const type = chart.type.toLowerCase();
  if (drawGeneralChart(ctx, chart, top, canvas.width, canvas.height)) return canvas;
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
