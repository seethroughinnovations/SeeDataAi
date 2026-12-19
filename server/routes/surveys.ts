import { z } from "zod";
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
    if (rowsRaw.length - 1 > 500) fail(400, "CSV can include at most 500 data rows.");
    if (input.mode === "data") {
      if (!db().prepare("SELECT 1 FROM surveys WHERE id = ?").get(id)) fail(404, "Survey not found.");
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
      return json(repo.transaction(() => {
        const saved = repo.saveDataSource({ surveyId: id, title: parsed.title, description: "Imported from CSV.", fields: parsed.fields });
        const created = repo.getDataSource(saved.id);
        for (const row of rows) repo.insertDataRow(created, row.answers, row.submittedAt);
        return { id: created.id, rowCount: rows.length, kind: "data" as const };
      }), 201);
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
    return json(repo.transaction(() => {
      const saved = repo.saveForm(form);
      const created = repo.getForm(saved.id);
      for (const row of rows) repo.insertResponse(created, row.answers, row.submittedAt);
      return { id: created.id, responseCount: rows.length, kind: "form" as const };
    }), 201);
  }
  if ((method === "POST" || method === "PUT") && action !== "import") {
    const input = surveyInput.parse(await readBody(request));
    return json(repo.saveSurvey(input.name, input.description, method === "PUT" ? id : undefined));
  }
  if (method === "DELETE" && id) { repo.deleteEntity("surveys", id); return json({ ok: true }); }
}
