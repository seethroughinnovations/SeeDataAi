import { ROW_LIMIT } from "@/lib/row-limit";
import { z } from "zod";
import { HttpError, fail } from "@/server/errors";
import { csvEscape } from "@/server/http/csv";
import { json, readBody } from "@/server/http/response";
import * as repo from "@/server/repositories";
import { validateAnswers } from "@/server/validation";

export async function handleResponses(request: Request, method: string, id: string, action?: string) {
  if (action === "import" && method === "POST") {
    const form = await repo.getForm(id);
    const input = z.object({
      csv: z.string().min(1).max(2 * 1024 * 1024),
    }).parse(await readBody(request));
    const { parseCsv, validateResponseCsv, responseRowsFromCsv } = await import("@/lib/csv");
    const rowsRaw = parseCsv(input.csv.replace(/^\uFEFF/, ""));
    if (!rowsRaw.length) fail(400, "CSV is empty.");
    if (rowsRaw.length - 1 > ROW_LIMIT) fail(400, `CSV can include at most ${ROW_LIMIT} data rows.`);
    const check = validateResponseCsv(form, rowsRaw);
    if (!check.ok) fail(400, check.summary);
    let parsed;
    try {
      parsed = responseRowsFromCsv(form, rowsRaw);
    } catch (error) {
      fail(400, error instanceof Error ? error.message : "Invalid CSV rows.");
    }
    if (!parsed.length) fail(400, "CSV has no data rows.");
    const softForm = { ...form, fields: form.fields.map(field => ({ ...field, required: false, hidden: field.type === "image" || field.type === "images" ? true : field.hidden })) };
    const rows = parsed.map((row, index) => {
      try {
        return { answers: validateAnswers(softForm, row.answers), submittedAt: row.submittedAt };
      } catch (error) {
        fail(400, `Row ${index + 1}: ${error instanceof HttpError ? error.message : "invalid answers."}`);
      }
    });
    return json(await repo.importResponses(form, rows), 201);
  }
  if (method === "GET") {
    if (action === "csv") {
      const form = await repo.getForm(id);
      const fields = await repo.exportFields(form);
      const encoder = new TextEncoder();
      let offset = 0;
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(["Response ID", "Submitted At", ...fields.map(f => f.label)].map(csvEscape).join(",") + "\n"));
        },
        async pull(controller) {
          const page = await repo.responses(id, 500, offset);
          for (const row of page.rows) {
            const values = fields.map(f => ["image", "images"].includes(f.type) ? (row.answers[f.id] ? "Image available in response details" : "") : Array.isArray(row.answers[f.id]) ? (row.answers[f.id] as string[]).join("; ") : row.answers[f.id]);
            controller.enqueue(encoder.encode([row.id, row.submittedAt, ...values].map(csvEscape).join(",") + "\n"));
          }
          offset += page.rows.length;
          if (offset >= page.total || !page.rows.length) controller.close();
        },
      });
      return new Response(stream, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="responses.csv"', "Cache-Control": "no-store" } });
    }
    const url = new URL(request.url);
    const limit = Math.min(200, Math.max(1, Math.floor(Number(url.searchParams.get("limit")) || 50)));
    const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset")) || 0));
    return json(await repo.searchResponses(id, limit, offset, (url.searchParams.get("search") || "").slice(0, 500),
      url.searchParams.get("sort") || "submittedAt", url.searchParams.get("direction") || "desc", url.searchParams.get("field") || ""));
  }
}
