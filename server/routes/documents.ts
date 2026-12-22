import { z } from "zod";
import { json, readBody } from "@/server/http/response";
import * as repo from "@/server/repositories";

const documentBlock = z.object({
  id: z.string().min(1).max(100), type: z.enum(["text", "table", "chart", "stat"]), title: z.string().max(10000), text: z.string().max(100000),
  style: z.enum(["paragraph", "heading", "bullet"]).optional(),
  stat: z.object({ value: z.string().max(10000), context: z.string().max(10000), delta: z.string().max(10000), sentiment: z.string().max(10000) }).optional(),
  headers: z.array(z.string().max(10000)).max(100).optional(), rows: z.array(z.array(z.string().max(10000)).max(100)).max(1000).optional(),
  chart: z.object({ type: z.string().max(100), labels: z.array(z.string().max(10000)).max(1000), values: z.array(z.number()).max(1000), metricLabel: z.string().max(10000), series: z.array(z.object({ name: z.string().max(10000), values: z.array(z.number()).max(1000), errors: z.array(z.number()).max(1000).optional() })).max(20).optional(), errors: z.array(z.number()).max(1000).optional() }).optional(),
}).superRefine((block, ctx) => {
  if (block.type === "table" && (!block.headers || !block.rows)) ctx.addIssue({ code: "custom", message: "Table data is required." });
  if (block.type === "stat" && !block.stat) ctx.addIssue({ code: "custom", message: "Statistic data is required." });
  if (block.type === "chart" && !block.chart) ctx.addIssue({ code: "custom", message: "Chart data is required." });
});

export async function handleDocuments(request: Request, method: string, id?: string, action?: string) {
  if (!id && method === "GET") return json(await repo.listDocuments());
  if (!id && method === "POST") {
    const input = z.object({ title: z.string().trim().min(1).max(200) }).parse(await readBody(request));
    return json(await repo.createDocument(input.title), 201);
  }
  if (id && !action && method === "GET") return json(await repo.getDocument(id));
  if (id && !action && method === "PUT") {
    const input = z.object({ title: z.string().trim().min(1).max(200), blocks: z.array(documentBlock).max(1000), version: z.number().int().positive() }).parse(await readBody(request));
    return json(await repo.updateDocument(id, input.title, input.blocks, input.version));
  }
  if (id && action === "blocks" && method === "POST") {
    const input = z.object({ block: documentBlock, version: z.number().int().positive() }).parse(await readBody(request));
    return json(await repo.appendDocumentBlock(id, input.block, input.version));
  }
}
