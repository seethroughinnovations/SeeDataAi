import { randomUUID } from "node:crypto";
import { db, transaction } from "@/server/db";
import { fail } from "@/server/errors";
import type { DataRow, DataSource, Form } from "@/lib/types";

export function getDataSource(id: string): DataSource {
  const row = db().prepare("SELECT * FROM data_sources WHERE id = ?").get(id);
  if (!row) return fail(404, "Data source not found.");
  return { ...row, fields: JSON.parse(String(row.fields)) } as unknown as DataSource;
}
export function saveDataSource(input: Pick<DataSource, "surveyId" | "title" | "description" | "fields">) {
  if (!db().prepare("SELECT 1 FROM surveys WHERE id = ?").get(input.surveyId)) fail(404, "Survey not found.");
  const id = randomUUID();
  db().prepare("INSERT INTO data_sources VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, input.surveyId, input.title, input.description, JSON.stringify(input.fields), new Date().toISOString());
  return { id };
}
export function deleteDataSource(id: string) {
  if (!db().prepare("DELETE FROM data_sources WHERE id = ?").run(id).changes) fail(404, "Data source not found.");
  const prefix = `source_${id}_`;
  db().prepare("DELETE FROM reports WHERE id = ? OR substr(id, 1, length(?)) = ?").run(`source_${id}`, prefix, prefix);
}
export function insertDataRow(source: DataSource, answers: DataRow["answers"], submittedAt?: string) {
  const id = randomUUID();
  const when = submittedAt && !Number.isNaN(Date.parse(submittedAt)) ? new Date(submittedAt).toISOString() : new Date().toISOString();
  db().prepare("INSERT INTO data_rows VALUES (?, ?, ?, ?, ?)").run(id, source.surveyId, source.id, when, JSON.stringify(answers));
  return { id };
}
export function importDataRows(source: DataSource, rows: { answers: DataRow["answers"]; submittedAt?: string }[]) {
  return transaction(() => {
    for (const row of rows) insertDataRow(source, row.answers, row.submittedAt);
    return { count: rows.length };
  });
}
export function dataRows(sourceId: string, limit: number, offset: number) {
  getDataSource(sourceId);
  const rows = db().prepare("SELECT * FROM data_rows WHERE sourceId = ? ORDER BY submittedAt DESC, id DESC LIMIT ? OFFSET ?").all(sourceId, limit, offset);
  const total = Number(db().prepare("SELECT COUNT(*) AS count FROM data_rows WHERE sourceId = ?").get(sourceId)?.count);
  return { total, rows: rows.map(parseDataRow) };
}
export function searchDataRows(sourceId: string, limit: number, offset: number, search: string, sort: string, direction: string) {
  const source = getDataSource(sourceId);
  const validField = source.fields.some(field => field.id === sort);
  const order = direction === "asc" ? "ASC" : "DESC";
  const sortExpression = validField ? "json_extract(answers, ?)" : "submittedAt";
  const pattern = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
  const where = "sourceId = ? AND (submittedAt LIKE ? ESCAPE '\\' OR answers LIKE ? ESCAPE '\\')";
  const parameters = [sourceId, pattern, pattern];
  const total = Number(db().prepare(`SELECT COUNT(*) AS count FROM data_rows WHERE ${where}`).get(...parameters)?.count);
  const sortParameters = validField ? [`$."${sort}"`] : [];
  const rows = db().prepare(`SELECT * FROM data_rows WHERE ${where} ORDER BY ${sortExpression} ${order}, id DESC LIMIT ? OFFSET ?`)
    .all(...parameters, ...sortParameters, limit, offset);
  return { total, rows: rows.map(parseDataRow) };
}
export function parseDataRow(row: Record<string, unknown>): DataRow {
  return { ...row, answers: JSON.parse(String(row.answers)) } as unknown as DataRow;
}
export function dataSourceAsForm(source: DataSource): Form {
  return { ...source, version: 1 };
}
