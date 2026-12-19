import { randomUUID } from "node:crypto";
import { db, transaction } from "./db";
import { fail } from "./errors";
import type {
  Field, Form, DataSource, DataRow, ResponseRecord, Survey, Report, Workspace, WorkspaceDocument, DocumentBlock,
  LinkActivityEvent, LinkActivityPage, LinkEventInput, LinkEventType, LinkTrackingDashboard,
} from "../lib/types";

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
  const dataSources = database.prepare("SELECT * FROM data_sources ORDER BY createdAt DESC").all().map(row => ({
    ...row, fields: JSON.parse(String(row.fields)),
  })) as unknown as DataSource[];
  const reports: Record<string, Report> = {};
  for (const row of database.prepare("SELECT * FROM reports").all()) {
    reports[String(row.id)] = { ...row, data: JSON.parse(String(row.data)) } as unknown as Report;
  }
  const counts: Record<string, number> = {};
  for (const row of database.prepare("SELECT formId, COUNT(*) AS count FROM responses GROUP BY formId").all()) {
    counts[String(row.formId)] = Number(row.count);
  }
  const sourceCounts: Record<string, number> = {};
  for (const row of database.prepare("SELECT sourceId, COUNT(*) AS count FROM data_rows GROUP BY sourceId").all()) {
    sourceCounts[String(row.sourceId)] = Number(row.count);
  }
  return { surveys, forms, dataSources, reports, counts, sourceCounts };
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

function deviceFromUa(ua: string): string {
  const value = ua.toLowerCase();
  if (!value) return "unknown";
  if (/bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram/i.test(value)) return "bot";
  if (/ipad|tablet|kindle|playbook|silk|(android(?!.*mobile))/i.test(value)) return "tablet";
  if (/mobi|iphone|ipod|android|windows phone|opera mini/i.test(value)) return "mobile";
  return "desktop";
}

function hostLabel(referrer: string): string {
  if (!referrer) return "Direct";
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, "");
    return host || "Direct";
  } catch {
    return "Direct";
  }
}

export function insertLinkEvent(form: Form, input: LinkEventInput, at = new Date().toISOString()) {
  const type = input.type;
  if (!["view", "start", "submit"].includes(type)) fail(400, "Invalid event type.");
  const userAgent = String(input.userAgent || "").slice(0, 500);
  db().prepare(`INSERT INTO link_events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(
      randomUUID(),
      form.surveyId,
      form.id,
      type,
      at,
      String(input.visitorKey || "").slice(0, 100),
      String(input.referrer || "").slice(0, 500),
      String(input.utmSource || "").slice(0, 100),
      String(input.utmMedium || "").slice(0, 100),
      String(input.utmCampaign || "").slice(0, 100),
      userAgent,
      deviceFromUa(userAgent),
    );
  return { ok: true };
}

function rate(part: number, whole: number) {
  return whole ? Math.round((part / whole) * 1000) / 10 : 0;
}

function topCounts(rows: { label: string; value: number }[], limit = 6) {
  return rows
    .filter(row => row.label && row.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

export function linkTracking(surveyId: string, rangeDays: number | null, formId?: string | null): LinkTrackingDashboard {
  if (!db().prepare("SELECT 1 FROM surveys WHERE id = ?").get(surveyId)) fail(404, "Survey not found.");
  const forms = db().prepare("SELECT id, title FROM forms WHERE surveyId = ? ORDER BY createdAt DESC").all(surveyId) as { id: string; title: string }[];
  const titles = Object.fromEntries(forms.map(f => [f.id, f.title]));
  const since = rangeDays ? new Date(Date.now() - rangeDays * 86400000).toISOString() : null;
  const clauses = ["surveyId = ?"];
  const params: (string | number | null)[] = [surveyId];
  if (since) { clauses.push("at >= ?"); params.push(since); }
  if (formId) {
    if (!titles[formId]) fail(404, "Form not found.");
    clauses.push("formId = ?");
    params.push(formId);
  }
  const where = clauses.join(" AND ");
  const database = db();
  const bind = [...params] as [string, ...string[]];
  const totalsRow = database.prepare(`
    SELECT
      SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END) AS views,
      SUM(CASE WHEN type = 'start' THEN 1 ELSE 0 END) AS starts,
      SUM(CASE WHEN type = 'submit' THEN 1 ELSE 0 END) AS submits,
      COUNT(DISTINCT CASE WHEN visitorKey != '' THEN visitorKey END) AS uniqueVisitors
    FROM link_events WHERE ${where}
  `).get(...bind) as Record<string, number | null>;
  const views = Number(totalsRow?.views || 0);
  const starts = Number(totalsRow?.starts || 0);
  const submits = Number(totalsRow?.submits || 0);
  const uniqueVisitors = Number(totalsRow?.uniqueVisitors || 0);

  const formRows = database.prepare(`
    SELECT formId,
      SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END) AS views,
      SUM(CASE WHEN type = 'start' THEN 1 ELSE 0 END) AS starts,
      SUM(CASE WHEN type = 'submit' THEN 1 ELSE 0 END) AS submits,
      COUNT(DISTINCT CASE WHEN visitorKey != '' THEN visitorKey END) AS uniqueVisitors
    FROM link_events WHERE ${where}
    GROUP BY formId
  `).all(...bind) as { formId: string; views: number; starts: number; submits: number; uniqueVisitors: number }[];
  const byForm = Object.fromEntries(formRows.map(row => [row.formId, row]));
  const formStats = (formId ? forms.filter(f => f.id === formId) : forms).map(f => {
    const row = byForm[f.id];
    const fViews = Number(row?.views || 0);
    const fStarts = Number(row?.starts || 0);
    const fSubmits = Number(row?.submits || 0);
    return {
      formId: f.id,
      title: f.title,
      views: fViews,
      starts: fStarts,
      submits: fSubmits,
      uniqueVisitors: Number(row?.uniqueVisitors || 0),
      conversionRate: rate(fSubmits, fViews),
      startRate: rate(fStarts, fViews),
    };
  });

  const dayCount = rangeDays || 30;
  const seriesMap = new Map<string, { views: number; starts: number; submits: number }>();
  for (let i = dayCount - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    seriesMap.set(day, { views: 0, starts: 0, submits: 0 });
  }
  const seriesRows = database.prepare(`
    SELECT substr(at, 1, 10) AS day, type, COUNT(*) AS count
    FROM link_events WHERE ${where}
    GROUP BY day, type
  `).all(...bind) as { day: string; type: LinkEventType; count: number }[];
  for (const row of seriesRows) {
    const bucket = seriesMap.get(row.day) || { views: 0, starts: 0, submits: 0 };
    if (row.type === "view") bucket.views = Number(row.count);
    if (row.type === "start") bucket.starts = Number(row.count);
    if (row.type === "submit") bucket.submits = Number(row.count);
    seriesMap.set(row.day, bucket);
  }
  const series = [...seriesMap.entries()].map(([date, counts]) => ({ date, ...counts }));

  const referrerMap: Record<string, number> = {};
  for (const row of database.prepare(`
    SELECT referrer AS label, COUNT(*) AS value FROM link_events
    WHERE ${where} AND type = 'view' GROUP BY referrer
  `).all(...bind) as { label: string; value: number }[]) {
    const label = hostLabel(String(row.label || ""));
    referrerMap[label] = (referrerMap[label] || 0) + Number(row.value);
  }

  const devices = topCounts((database.prepare(`
    SELECT device AS label, COUNT(*) AS value FROM link_events
    WHERE ${where} AND type = 'view' GROUP BY device
  `).all(...bind) as { label: string; value: number }[]).map(row => ({
    label: String(row.label || "unknown"),
    value: Number(row.value),
  })));

  const sources = topCounts((database.prepare(`
    SELECT CASE WHEN utmSource != '' THEN utmSource ELSE 'none' END AS label, COUNT(*) AS value
    FROM link_events WHERE ${where} AND type = 'view' GROUP BY label
  `).all(...bind) as { label: string; value: number }[]).map(row => ({
    label: row.label === "none" ? "No UTM" : String(row.label),
    value: Number(row.value),
  })));

  const recent = (database.prepare(`
    SELECT id, formId, type, at, referrer, utmSource, device
    FROM link_events WHERE ${where}
    ORDER BY at DESC LIMIT 8
  `).all(...bind) as {
    id: string; formId: string; type: LinkEventType; at: string; referrer: string; utmSource: string; device: string;
  }[]).map(row => mapActivityRow(row, titles));

  return {
    surveyId,
    rangeDays,
    totals: {
      views,
      starts,
      submits,
      uniqueVisitors,
      conversionRate: rate(submits, views),
      startRate: rate(starts, views),
    },
    series,
    forms: formStats,
    referrers: topCounts(Object.entries(referrerMap).map(([label, value]) => ({ label, value }))),
    devices,
    sources,
    recent,
  };
}

function mapActivityRow(row: {
  id: string; formId: string; type: LinkEventType; at: string; referrer: string; utmSource: string; device: string;
}, titles: Record<string, string>): LinkActivityEvent {
  return {
    id: row.id,
    formId: row.formId,
    formTitle: titles[row.formId] || "Form",
    type: row.type,
    at: row.at,
    referrer: hostLabel(row.referrer),
    source: row.utmSource || "Direct",
    device: row.device || "unknown",
  };
}

export function linkActivity(
  surveyId: string,
  options: {
    limit: number;
    offset: number;
    search?: string;
    from?: string | null;
    to?: string | null;
    formId?: string | null;
    type?: string | null;
  },
): LinkActivityPage {
  if (!db().prepare("SELECT 1 FROM surveys WHERE id = ?").get(surveyId)) fail(404, "Survey not found.");
  const forms = db().prepare("SELECT id, title FROM forms WHERE surveyId = ?").all(surveyId) as { id: string; title: string }[];
  const titles = Object.fromEntries(forms.map(f => [f.id, f.title]));
  const clauses = ["e.surveyId = ?"];
  const params: string[] = [surveyId];
  if (options.formId) {
    if (!titles[options.formId]) fail(404, "Form not found.");
    clauses.push("e.formId = ?");
    params.push(options.formId);
  }
  if (options.type && ["view", "start", "submit"].includes(options.type)) {
    clauses.push("e.type = ?");
    params.push(options.type);
  }
  if (options.from) {
    clauses.push("e.at >= ?");
    params.push(new Date(options.from).toISOString());
  }
  if (options.to) {
    const end = new Date(options.to);
    end.setHours(23, 59, 59, 999);
    clauses.push("e.at <= ?");
    params.push(end.toISOString());
  }
  const search = (options.search || "").trim();
  if (search) {
    const pattern = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
    clauses.push(`(
      e.type LIKE ? ESCAPE '\\' OR e.referrer LIKE ? ESCAPE '\\' OR e.utmSource LIKE ? ESCAPE '\\' OR e.device LIKE ? ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM forms f WHERE f.id = e.formId AND f.title LIKE ? ESCAPE '\\')
    )`);
    params.push(pattern, pattern, pattern, pattern, pattern);
  }
  const where = clauses.join(" AND ");
  const bind = [...params] as [string, ...string[]];
  const total = Number(db().prepare(`SELECT COUNT(*) AS count FROM link_events e WHERE ${where}`).get(...bind)?.count || 0);
  const rows = (db().prepare(`
    SELECT e.id, e.formId, e.type, e.at, e.referrer, e.utmSource, e.device
    FROM link_events e WHERE ${where}
    ORDER BY e.at DESC, e.id DESC LIMIT ? OFFSET ?
  `).all(...bind, options.limit, options.offset) as {
    id: string; formId: string; type: LinkEventType; at: string; referrer: string; utmSource: string; device: string;
  }[]).map(row => mapActivityRow(row, titles));
  return { total, rows };
}
