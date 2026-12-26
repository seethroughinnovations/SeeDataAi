import { ROW_LIMIT } from "@/lib/row-limit";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { HttpError, fail } from "@/server/errors";
import { json, readBody } from "@/server/http/response";
import * as repo from "@/server/repositories";
import { formInput, surveyInput, validateAnswers } from "@/server/validation";
import type { DataSource, Form } from "@/lib/types";

export async function handleSurveys(request: Request, method: string, id?: string, action?: string) {
  if (id && action === "import" && method === "POST") {
    const input = z.object({
      csv: z.string().min(1).max(2 * 1024 * 1024),
      title: z.string().trim().max(200).optional(),
      mode: z.enum(["form", "data"]).default("form"),
    }).parse(await readBody(request));
    const { parseCsv, parseSurveyCsv, parseDataSourceCsv } = await import("@/lib/csv");
    const rowsRaw = parseCsv(input.csv.replace(/^\uFEFF/, ""));
    if (!rowsRaw.length) fail(400, "CSV is empty.");
    if (rowsRaw.length - 1 > ROW_LIMIT) fail(400, `CSV can include at most ${ROW_LIMIT} data rows.`);
    if (input.mode === "data") {
      if (!(await (await db()).prepare("SELECT 1 FROM surveys WHERE id = ?").get(id))) fail(404, "Survey not found.");
      let parsed;
      try {
        parsed = parseDataSourceCsv(rowsRaw, input.title || "Imported data");
      } catch (error) {
        fail(400, error instanceof Error ? error.message : "Invalid CSV.");
      }
      const sourceDraft = { id: "pending", surveyId: id, title: parsed.title, description: "Imported from CSV.", fields: parsed.fields, createdAt: "" } as DataSource;
      const softForm = { ...repo.dataSourceAsForm(sourceDraft), fields: sourceDraft.fields.map(field => ({ ...field, required: false, hidden: field.type === "image" || field.type === "images" ? true : field.hidden })) };
      const rows = parsed.rows.map((row, index) => {
        try {
          return { answers: validateAnswers(softForm, row.answers), submittedAt: row.submittedAt };
        } catch (error) {
          fail(400, `Row ${index + 1}: ${error instanceof HttpError ? error.message : "invalid answers."}`);
        }
      });
      const created = {
        id: randomUUID(), surveyId: id, title: parsed.title, description: "Imported from CSV.",
        fields: parsed.fields, createdAt: new Date().toISOString(),
      } as DataSource;
      await repo.batch([
        repo.dataSourceInsert(created.id, created, created.createdAt),
        ...repo.dataRowsStatements(created, rows),
      ]);
      return json({ id: created.id, rowCount: rows.length, kind: "data" as const }, 201);
    }
    let parsed;
    try {
      parsed = parseSurveyCsv(rowsRaw, input.title || "Imported form");
    } catch (error) {
      fail(400, error instanceof Error ? error.message : "Invalid CSV.");
    }
    const form = formInput.parse({
      surveyId: id,
      title: parsed.title,
      description: parsed.rows.length ? "Imported from CSV." : "Form created from CSV import.",
      fields: parsed.fields,
    }) as Form;
    const draft = { ...form, id: "pending", createdAt: "", version: 1 };
    const softForm = { ...draft, fields: draft.fields.map(field => ({ ...field, required: false, hidden: field.type === "image" || field.type === "images" ? true : field.hidden })) };
    const rows = parsed.rows.map((row, index) => {
      try {
        return { answers: validateAnswers(softForm, row.answers), submittedAt: row.submittedAt };
      } catch (error) {
        fail(400, `Row ${index + 1}: ${error instanceof HttpError ? error.message : "invalid answers."}`);
      }
    });
    if (!(await (await db()).prepare("SELECT 1 FROM surveys WHERE id = ?").get(id))) fail(404, "Survey not found.");
    const created = { ...form, id: randomUUID(), createdAt: new Date().toISOString(), version: 1 };
    await repo.batch([
      repo.formInsertStatement(created.id, created, created.createdAt),
      ...repo.responseInsertStatements(created, rows),
    ]);
    return json({ id: created.id, responseCount: rows.length, kind: "form" as const }, 201);
  }
  if ((method === "POST" || method === "PUT") && action !== "import") {
    const input = surveyInput.parse(await readBody(request));
    return json(await repo.saveSurvey(input.name, input.description, method === "PUT" ? id : undefined));
  }
  if (method === "DELETE" && id) { await repo.deleteEntity("surveys", id); return json({ ok: true }); }
}
