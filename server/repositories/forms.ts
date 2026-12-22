import { randomUUID } from "node:crypto";
import { db, type BatchStatement } from "@/server/db";
import { fail } from "@/server/errors";
import type { Field, Form } from "@/lib/types";

export async function getForm(id: string): Promise<Form> {
  const row = await (await db()).prepare("SELECT * FROM forms WHERE id = ?").get(id);
  if (!row) return fail(404, "Form not found.");
  return { ...row, fields: JSON.parse(String(row.fields)) } as unknown as Form;
}

export async function saveForm(input: Form, id?: string) {
  const database = await db();
  if (!(await database.prepare("SELECT 1 FROM surveys WHERE id = ?").get(input.surveyId))) fail(404, "Survey not found.");
  if (id) {
    const result = await database.prepare("UPDATE forms SET title = ?, description = ?, fields = ?, version = version + 1 WHERE id = ? AND surveyId = ? AND version = ?")
      .run(input.title, input.description, JSON.stringify(input.fields), id, input.surveyId, input.version);
    if (!result.changes) fail(409, "This form changed. Refresh and review your edits.");
  } else {
    id = randomUUID();
    await database.prepare("INSERT INTO forms VALUES (?, ?, ?, ?, ?, ?, 1)")
      .run(id, input.surveyId, input.title, input.description, JSON.stringify(input.fields), new Date().toISOString());
  }
  return { id };
}
export function formInsertStatement(id: string, input: Form, createdAt: string): BatchStatement {
  return {
    sql: "INSERT INTO forms VALUES (?, ?, ?, ?, ?, ?, 1)",
    params: [id, input.surveyId, input.title, input.description, JSON.stringify(input.fields), createdAt],
  };
}
export async function deleteEntity(kind: "surveys" | "forms", id: string) {
  if (!(await (await db()).prepare(`DELETE FROM ${kind} WHERE id = ?`).run(id)).changes) fail(404, "Record not found.");
}

export async function exportFields(form: Form): Promise<Field[]> {
  const fields = [...form.fields];
  const known = new Set(fields.map(field => field.id));
  const snapshots = await (await db()).prepare("SELECT DISTINCT fields FROM responses WHERE formId = ?").all(form.id);
  for (const snapshot of snapshots) {
    for (const field of JSON.parse(String(snapshot.fields)) as Field[]) {
      if (!known.has(field.id)) {
        fields.push(field);
        known.add(field.id);
      }
    }
  }
  return fields;
}
