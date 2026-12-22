import type { Answer, DocumentBlock, Field, Report } from "@/lib/types";
import { inferentialDocumentBlocks } from "./inferential-blocks";
import { generalDocumentBlocks } from "./general-blocks";

export function displayAnswer(field: Field, answer?: Answer) {
  if (["image", "images"].includes(field.type)) return answer ? `${Array.isArray(answer) ? answer.length : 1} image(s)` : "—";
  return Array.isArray(answer) ? answer.join(field.type === "date_range" ? " to " : ", ") : String(answer ?? "—");
}

export function reportDocumentBlocks(report: Report): DocumentBlock[] {
  const data = report.data;
  if (data.inferential) return inferentialDocumentBlocks(data.inferential);
  if (data.general) return generalDocumentBlocks(data.general);
  const blocks: DocumentBlock[] = [
    { id: crypto.randomUUID(), type: "text", title: data.reportTitle, text: [data.subtitle, data.executiveSummary].filter(Boolean).join("\n\n"), style: "heading" },
  ];
  for (const k of data.kpis) {
    blocks.push({ id: crypto.randomUUID(), type: "stat", title: k.label, text: "", stat: { value: k.value, context: k.context, delta: k.delta, sentiment: k.sentiment } });
  }
  for (const c of data.charts) {
    blocks.push({ id: crypto.randomUUID(), type: "chart", title: c.title, text: [c.subtitle, c.insight].filter(Boolean).join("\n\n"), chart: { type: c.type, labels: c.labels, values: c.values, metricLabel: c.metricLabel, series: c.series, errors: c.errors } });
  }
  for (const t of data.tables) {
    blocks.push({ id: crypto.randomUUID(), type: "table", title: t.title, text: t.description, headers: t.headers, rows: t.rows });
  }
  for (const f of data.keyFindings) {
    blocks.push({ id: crypto.randomUUID(), type: "text", title: f.title, text: [f.detail, f.evidence].filter(Boolean).join("\n\n") });
  }
  for (const r of data.recommendations) {
    blocks.push({ id: crypto.randomUUID(), type: "text", title: r.title, text: [r.priority, r.action, r.owner, r.expectedImpact].filter(Boolean).join("\n\n") });
  }
  return blocks.slice(0, 1000);
}
