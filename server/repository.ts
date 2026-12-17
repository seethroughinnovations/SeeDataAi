import { randomUUID } from "node:crypto";
import { db, transaction } from "./db";
import { fail } from "./errors";
import type { Field, Form, ResponseRecord, Survey, Report, Workspace, WorkspaceDocument, DocumentBlock } from "../lib/types";

export function getForm(id: string): Form {
  const row = db().prepare("SELECT * FROM forms WHERE id = ?").get(id);
  if (!row) return fail(404, "Form not found.");
  return { ...row, fields: JSON.parse(String(row.fields)) } as unknown as Form;
}
export function workspace(): Workspace {
  const database = db();
  const surveys = database.prepare("SELECT * FROM surveys ORDER BY createdAt DESC").all() as unknown as Survey[];
  const forms = database.prepare("SELECT * FROM forms ORDER BY createdAt DESC").all().map(row => ({
    ...row, fields: JSON.parse(String(row.fields)),
  })) as unknown as Form[];
  const reports: Record<string, Report> = {};
  for (const row of database.prepare("SELECT * FROM reports").all()) {
    reports[String(row.id)] = { ...row, data: JSON.parse(String(row.data)) } as unknown as Report;
  }
  const counts: Record<string, number> = {};
  for (const row of database.prepare("SELECT formId, COUNT(*) AS count FROM responses GROUP BY formId").all()) {
    counts[String(row.formId)] = Number(row.count);
  }
  return { surveys, forms, reports, counts };
}
export function saveSurvey(name: string, description: string, id?: string) {
  if (id) {
    const result = db().prepare("UPDATE surveys SET name = ?, description = ? WHERE id = ?").run(name, description, id);
    if (!result.changes) fail(404, "Survey not found.");
  } else {
    id = randomUUID();
    db().prepare("INSERT INTO surveys VALUES (?, ?, ?, ?)").run(id, name, description, new Date().toISOString());
  }
  return { id };
}
export function saveForm(input: Form, id?: string) {
  if (!db().prepare("SELECT 1 FROM surveys WHERE id = ?").get(input.surveyId)) fail(404, "Survey not found.");
  if (id) {
    const result = db().prepare("UPDATE forms SET title = ?, description = ?, fields = ?, version = version + 1 WHERE id = ? AND surveyId = ? AND version = ?")
      .run(input.title, input.description, JSON.stringify(input.fields), id, input.surveyId, input.version);
    if (!result.changes) fail(409, "This form changed. Refresh and review your edits.");
  } else {
    id = randomUUID();
    db().prepare("INSERT INTO forms VALUES (?, ?, ?, ?, ?, ?, 1)")
      .run(id, input.surveyId, input.title, input.description, JSON.stringify(input.fields), new Date().toISOString());
  }
  return { id };
}
export function deleteEntity(kind: "surveys" | "forms", id: string) {
  if (!db().prepare(`DELETE FROM ${kind} WHERE id = ?`).run(id).changes) fail(404, "Record not found.");
}
export function insertResponse(form: Form, answers: ResponseRecord["answers"], submittedAt?: string) {
  const id = randomUUID();
  const when = submittedAt && !Number.isNaN(Date.parse(submittedAt)) ? new Date(submittedAt).toISOString() : new Date().toISOString();
  db().prepare("INSERT INTO responses VALUES (?, ?, ?, ?, ?, ?)").run(id, form.surveyId, form.id,
    when, JSON.stringify(answers), JSON.stringify(form.fields));
  return { id };
}
export function importResponses(form: Form, rows: { answers: ResponseRecord["answers"]; submittedAt?: string }[]) {
  return transaction(() => {
    for (const row of rows) insertResponse(form, row.answers, row.submittedAt);
    return { count: rows.length };
  });
}
export function responses(formId: string, limit: number, offset: number) {
  getForm(formId);
  const rows = db().prepare("SELECT * FROM responses WHERE formId = ? ORDER BY submittedAt DESC, id DESC LIMIT ? OFFSET ?").all(formId, limit, offset);
  const total = Number(db().prepare("SELECT COUNT(*) AS count FROM responses WHERE formId = ?").get(formId)?.count);
  return { total, rows: rows.map(parseResponse) };
}
export function searchResponses(formId: string, limit: number, offset: number, search: string, sort: string, direction: string) {
  const form = getForm(formId);
  const validField = form.fields.some(field => field.id === sort);
  const order = direction === "asc" ? "ASC" : "DESC";
  const sortExpression = validField ? "json_extract(answers, ?)" : "submittedAt";
  const pattern = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
  const where = "formId = ? AND (submittedAt LIKE ? ESCAPE '\\' OR answers LIKE ? ESCAPE '\\')";
  const parameters = [formId, pattern, pattern];
  const total = Number(db().prepare(`SELECT COUNT(*) AS count FROM responses WHERE ${where}`).get(...parameters)?.count);
  const sortParameters = validField ? [`$."${sort}"`] : [];
  const rows = db().prepare(`SELECT * FROM responses WHERE ${where} ORDER BY ${sortExpression} ${order}, id DESC LIMIT ? OFFSET ?`)
    .all(...parameters, ...sortParameters, limit, offset);
  return { total, rows: rows.map(parseResponse) };
}
export function parseResponse(row: Record<string, unknown>): ResponseRecord {
  return { ...row, answers: JSON.parse(String(row.answers)), fields: JSON.parse(String(row.fields)) } as unknown as ResponseRecord;
}
export function exportFields(form: Form): Field[] {
  const fields = [...form.fields];
  const known = new Set(fields.map(field => field.id));
  const snapshots = db().prepare("SELECT DISTINCT fields FROM responses WHERE formId = ?").all(form.id);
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
export function saveReport(report: Report) {
  db().prepare(`INSERT INTO reports VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET
    generatedAt = excluded.generatedAt, responseCount = excluded.responseCount, data = excluded.data`)
    .run(report.id, report.surveyId, report.formId, report.generatedAt, report.responseCount, JSON.stringify(report.data));
}
export { transaction };

export function getDocument(id: string): WorkspaceDocument {
  const row = db().prepare("SELECT * FROM documents WHERE id = ?").get(id);
  if (!row) return fail(404, "Document not found.");
  return { ...row, blocks: JSON.parse(String(row.blocks)) } as unknown as WorkspaceDocument;
}
export function listDocuments(): WorkspaceDocument[] {
  return db().prepare("SELECT * FROM documents ORDER BY updatedAt DESC, id").all().map(row => ({ ...row, blocks: JSON.parse(String(row.blocks)) })) as unknown as WorkspaceDocument[];
}
export function createDocument(title: string): WorkspaceDocument {
  const id = randomUUID(), now = new Date().toISOString();
  db().prepare("INSERT INTO documents VALUES (?, ?, ?, 1, ?, ?)").run(id, title, "[]", now, now);
  return getDocument(id);
}
export function updateDocument(id: string, title: string, blocks: DocumentBlock[], version: number): WorkspaceDocument {
  const result = db().prepare("UPDATE documents SET title = ?, blocks = ?, version = version + 1, updatedAt = ? WHERE id = ? AND version = ?")
    .run(title, JSON.stringify(blocks), new Date().toISOString(), id, version);
  if (!result.changes) { getDocument(id); fail(409, "This document changed in another tab. Your edits are still here; copy them before reloading."); }
  return getDocument(id);
}
export function appendDocumentBlock(id: string, block: DocumentBlock, version: number): WorkspaceDocument {
  return transaction(() => {
    const document = getDocument(id);
    if (document.version !== version) fail(409, "This document changed. Refresh the document list and try again.");
    return updateDocument(id, document.title, [...document.blocks, block], version);
  });
}
