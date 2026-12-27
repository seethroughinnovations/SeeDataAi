import { appendCsv } from "./csv-import";
import { randomUUID } from "node:crypto";
import { batch, db, type BatchStatement } from "@/server/db";
import type { Form, LinkEventInput, ResponseRecord } from "@/lib/types";
import { getForm } from "./forms";
import { linkEventStatement } from "./link-events";

function responseStatement(form: Form, answers: ResponseRecord["answers"], submittedAt?: string): { id: string; when: string; statement: BatchStatement } {
  const id = randomUUID();
  const when = submittedAt && !Number.isNaN(Date.parse(submittedAt)) ? new Date(submittedAt).toISOString() : new Date().toISOString();
  return {
    id,
    when,
    statement: {
      sql: "INSERT INTO responses VALUES (?, ?, ?, ?, ?, ?)",
      params: [id, form.surveyId, form.id, when, JSON.stringify(answers), JSON.stringify(form.fields)],
    },
  };
}

export async function insertResponse(form: Form, answers: ResponseRecord["answers"], submittedAt?: string, tracking?: Partial<LinkEventInput>) {
  const row = responseStatement(form, answers, submittedAt);
  const statements = [row.statement];
  if (tracking) statements.push(linkEventStatement(form, { type: "submit", ...tracking }, row.when));
  await batch(statements);
  return { id: row.id };
}
export function responseInsertStatements(form: Form, rows: { answers: ResponseRecord["answers"]; submittedAt?: string }[]): BatchStatement[] {
  return rows.map(row => responseStatement(form, row.answers, row.submittedAt).statement);
}
export async function importResponses(form: Form, rows: { answers: ResponseRecord["answers"]; submittedAt?: string }[]) {
  await appendCsv("responses", form.id, rows.map(row => responseStatement(form, row.answers, row.submittedAt).statement));
  return { count: rows.length };
}
export async function responses(formId: string, limit: number, offset: number) {
  await getForm(formId);
  const database = await db();
  const rows = await database.prepare("SELECT * FROM responses WHERE formId = ? ORDER BY submittedAt DESC, id DESC LIMIT ? OFFSET ?").all(formId, limit, offset);
  const total = Number((await database.prepare("SELECT COUNT(*) AS count FROM responses WHERE formId = ?").get(formId))?.count);
  return { total, rows: rows.map(parseResponse) };
}
export async function searchResponses(formId: string, limit: number, offset: number, search: string, sort: string, direction: string, field = "") {
  const form = await getForm(formId);
  const database = await db();
  const validField = form.fields.some(field => field.id === sort);
  const order = direction === "asc" ? "ASC" : "DESC";
  const sortExpression = validField ? "json_extract(answers, ?)" : "submittedAt";
  const pattern = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
  const scoped = search && form.fields.some(item => item.id === field);
  const where = scoped
    ? "formId = ? AND json_extract(answers, ?) LIKE ? ESCAPE '\\'"
    : "formId = ? AND (submittedAt LIKE ? ESCAPE '\\' OR answers LIKE ? ESCAPE '\\')";
  const parameters = scoped ? [formId, `$.${JSON.stringify(field)}`, pattern] : [formId, pattern, pattern];
  const total = Number((await database.prepare(`SELECT COUNT(*) AS count FROM responses WHERE ${where}`).get(...parameters))?.count);
  const sortParameters = validField ? [`$."${sort}"`] : [];
  const rows = await database.prepare(`SELECT * FROM responses WHERE ${where} ORDER BY ${sortExpression} ${order}, id DESC LIMIT ? OFFSET ?`)
    .all(...parameters, ...sortParameters, limit, offset);
  return { total, rows: rows.map(parseResponse) };
}
export function parseResponse(row: Record<string, unknown>): ResponseRecord {
  return { ...row, answers: JSON.parse(String(row.answers)), fields: JSON.parse(String(row.fields)) } as unknown as ResponseRecord;
}
