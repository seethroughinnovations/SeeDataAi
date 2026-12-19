import type { ReportTable } from "@/lib/types";
import { cronbachAlpha, fmt, interpretAlpha } from "@/server/analytics/stats";
import type { InferentialContext } from "../context";
import type { NumericField } from "../dataset";

export function appendReliabilitySection(ctx: InferentialContext) {
  let reliability: ReportTable | null = null;
  const formGroups = new Map<string, NumericField[]>();
  for (const field of ctx.numeric) {
    const list = formGroups.get(field.formTitle) || [];
    list.push(field);
    formGroups.set(field.formTitle, list);
  }
  ctx.reliabilityRows = [];
  for (const [formTitle, fields] of formGroups) {
    const items = fields.filter(field => ctx.dataset.forms.some(form => form.title === formTitle && form.fields.some(item => `${form.id}:${item.id}` === field.key && item.type === "rating")));
    if (items.length < 3) continue;
    const matrix: number[][] = items.map(() => []);
    ctx.rows.forEach((_, index) => {
      const values = items.map(item => item.values[index]);
      if (values.every(value => value !== null)) values.forEach((value, i) => matrix[i].push(value!));
    });
    const alpha = cronbachAlpha(matrix);
    if (alpha && Number.isFinite(alpha.alpha)) ctx.reliabilityRows.push([formTitle, String(alpha.k), fmt(alpha.alpha), interpretAlpha(alpha.alpha)]);
  }
  if (ctx.reliabilityRows.length) {
    reliability = { title: "4.8 Scale reliability", description: "Cronbach's alpha on rating items answered together.", headers: ["Scale", "Items", "Cronbach's alpha", "Interpretation"], rows: ctx.reliabilityRows };
    ctx.sections.push({ id: "4.8", title: "4.8 Scale reliability", tables: [reliability], charts: [], reading: `Scale reliability was ${ctx.reliabilityRows[0][3].toLowerCase()} (alpha = ${ctx.reliabilityRows[0][2]}).` });
  }
  return reliability;
}
