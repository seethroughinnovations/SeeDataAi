import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { fail } from "@/server/errors";
import type { DataSource, Form, Report, Survey, Workspace } from "@/lib/types";

export async function workspace(): Promise<Workspace> {
  const database = await db();
  const surveys = await database.prepare("SELECT * FROM surveys ORDER BY createdAt DESC").all() as unknown as Survey[];
  const forms = (await database.prepare("SELECT * FROM forms ORDER BY createdAt DESC").all()).map(row => ({
    ...row, fields: JSON.parse(String(row.fields)),
  })) as unknown as Form[];
  const dataSources = (await database.prepare("SELECT * FROM data_sources ORDER BY createdAt DESC").all()).map(row => ({
    ...row, fields: JSON.parse(String(row.fields)),
  })) as unknown as DataSource[];
  const reports: Record<string, Report> = {};
  for (const row of await database.prepare("SELECT * FROM reports WHERE instr(id, '@') = 0").all()) {
    reports[String(row.id)] = { ...row, data: JSON.parse(String(row.data)) } as unknown as Report;
  }
  const counts: Record<string, number> = {};
  for (const row of await database.prepare("SELECT formId, COUNT(*) AS count FROM responses GROUP BY formId").all()) {
    counts[String(row.formId)] = Number(row.count);
  }
  const sourceCounts: Record<string, number> = {};
  for (const row of await database.prepare("SELECT sourceId, COUNT(*) AS count FROM data_rows GROUP BY sourceId").all()) {
    sourceCounts[String(row.sourceId)] = Number(row.count);
  }
  return { surveys, forms, dataSources, reports, counts, sourceCounts };
}
export async function saveSurvey(name: string, description: string, id?: string) {
  const database = await db();
  if (id) {
    const result = await database.prepare("UPDATE surveys SET name = ?, description = ? WHERE id = ?").run(name, description, id);
    if (!result.changes) fail(404, "Survey not found.");
  } else {
    id = randomUUID();
    await database.prepare("INSERT INTO surveys VALUES (?, ?, ?, ?)").run(id, name, description, new Date().toISOString());
  }
  return { id };
}
