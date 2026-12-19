import { randomUUID } from "node:crypto";
import { db, transaction } from "@/server/db";
import type { Form, LinkEventInput, ResponseRecord } from "@/lib/types";
import { getForm } from "./forms";
import { insertLinkEvent } from "./link-events";

export function insertResponse(form: Form, answers: ResponseRecord["answers"], submittedAt?: string, tracking?: Partial<LinkEventInput>) {
  const id = randomUUID();
  const when = submittedAt && !Number.isNaN(Date.parse(submittedAt)) ? new Date(submittedAt).toISOString() : new Date().toISOString();
  db().prepare("INSERT INTO responses VALUES (?, ?, ?, ?, ?, ?)").run(id, form.surveyId, form.id,
    when, JSON.stringify(answers), JSON.stringify(form.fields));
  if (tracking) insertLinkEvent(form, { type: "submit", ...tracking }, when);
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
