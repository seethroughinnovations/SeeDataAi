import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { fail } from "@/server/errors";
import type { DataSource, Form, Report, Survey, Workspace } from "@/lib/types";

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
