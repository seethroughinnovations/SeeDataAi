import { appendCsv } from "./csv-import";
import { randomUUID } from "node:crypto";
import { batch, db, type BatchStatement } from "@/server/db";
import { fail } from "@/server/errors";
import type { DataRow, DataSource, Form } from "@/lib/types";

export async function getDataSource(id: string): Promise<DataSource> {
  const row = await (await db()).prepare("SELECT * FROM data_sources WHERE id = ?").get(id);
  if (!row) return fail(404, "Data source not found.");
  return { ...row, fields: JSON.parse(String(row.fields)) } as unknown as DataSource;
}
export async function saveDataSource(input: Pick<DataSource, "surveyId" | "title" | "description" | "fields">) {
  const database = await db();
  if (!(await database.prepare("SELECT 1 FROM surveys WHERE id = ?").get(input.surveyId))) fail(404, "Survey not found.");
  const id = randomUUID();
  await database.prepare("INSERT INTO data_sources VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, input.surveyId, input.title, input.description, JSON.stringify(input.fields), new Date().toISOString());
  return { id };
}
export async function deleteDataSource(id: string) {
  const prefix = `source_${id}_`;
  const [deleted] = await batch([
    { sql: "DELETE FROM data_sources WHERE id = ?", params: [id] },
    { sql: "DELETE FROM reports WHERE id = ? OR substr(id, 1, length(?)) = ?", params: [`source_${id}`, prefix, prefix] },
  ]);
  if (!deleted.changes) fail(404, "Data source not found.");
}
function dataRowStatement(source: DataSource, answers: DataRow["answers"], submittedAt?: string): { id: string; statement: BatchStatement } {
  const id = randomUUID();
  const when = submittedAt && !Number.isNaN(Date.parse(submittedAt)) ? new Date(submittedAt).toISOString() : new Date().toISOString();
  return {
    id,
    statement: {
      sql: "INSERT INTO data_rows VALUES (?, ?, ?, ?, ?)",
      params: [id, source.surveyId, source.id, when, JSON.stringify(answers)],
    },
  };
}
export async function insertDataRow(source: DataSource, answers: DataRow["answers"], submittedAt?: string) {
  const row = dataRowStatement(source, answers, submittedAt);
  await batch([row.statement]);
  return { id: row.id };
}
export async function importDataRows(source: DataSource, rows: { answers: DataRow["answers"]; submittedAt?: string }[]) {
  await appendCsv("data_rows", source.id, rows.map(row => dataRowStatement(source, row.answers, row.submittedAt).statement));
  return { count: rows.length };
}
export async function dataRows(sourceId: string, limit: number, offset: number) {
  await getDataSource(sourceId);
  const database = await db();
  const rows = await database.prepare("SELECT * FROM data_rows WHERE sourceId = ? ORDER BY submittedAt DESC, id DESC LIMIT ? OFFSET ?").all(sourceId, limit, offset);
  const total = Number((await database.prepare("SELECT COUNT(*) AS count FROM data_rows WHERE sourceId = ?").get(sourceId))?.count);
  return { total, rows: rows.map(parseDataRow) };
}
export async function searchDataRows(sourceId: string, limit: number, offset: number, search: string, sort: string, direction: string, field = "") {
  const source = await getDataSource(sourceId);
  const database = await db();
  const validField = source.fields.some(field => field.id === sort);
  const order = direction === "asc" ? "ASC" : "DESC";
  const sortExpression = validField ? "json_extract(answers, ?)" : "submittedAt";
  const pattern = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
  const scoped = search && source.fields.some(item => item.id === field);
  const where = scoped
    ? "sourceId = ? AND json_extract(answers, ?) LIKE ? ESCAPE '\\'"
    : "sourceId = ? AND (submittedAt LIKE ? ESCAPE '\\' OR answers LIKE ? ESCAPE '\\')";
  const parameters = scoped ? [sourceId, `$.${JSON.stringify(field)}`, pattern] : [sourceId, pattern, pattern];
  const total = Number((await database.prepare(`SELECT COUNT(*) AS count FROM data_rows WHERE ${where}`).get(...parameters))?.count);
  const sortParameters = validField ? [`$."${sort}"`] : [];
  const rows = await database.prepare(`SELECT * FROM data_rows WHERE ${where} ORDER BY ${sortExpression} ${order}, id DESC LIMIT ? OFFSET ?`)
    .all(...parameters, ...sortParameters, limit, offset);
  return { total, rows: rows.map(parseDataRow) };
}
export function parseDataRow(row: Record<string, unknown>): DataRow {
  return { ...row, answers: JSON.parse(String(row.answers)) } as unknown as DataRow;
}
export function dataSourceAsForm(source: DataSource): Form {
  return { ...source, version: 1 };
}

export function dataSourceInsert(id: string, input: Pick<DataSource, "surveyId" | "title" | "description" | "fields">, createdAt: string): BatchStatement {
  return {
    sql: "INSERT INTO data_sources VALUES (?, ?, ?, ?, ?, ?)",
    params: [id, input.surveyId, input.title, input.description, JSON.stringify(input.fields), createdAt],
  };
}

export function dataRowsStatements(source: DataSource, rows: { answers: DataRow["answers"]; submittedAt?: string }[]): BatchStatement[] {
  return rows.map(row => dataRowStatement(source, row.answers, row.submittedAt).statement);
}
