import { db } from "@/server/db";
import { fail } from "@/server/errors";
import type { Report } from "@/lib/types";

// Keep the stable latest ID. Archive and replace in one transaction on SQLite and D1.
export async function saveReport(report: Report) {
  await (await db()).batch([
    {
      sql: "INSERT INTO reports SELECT ?, surveyId, formId, generatedAt, responseCount, data FROM reports WHERE id = ?",
      params: [report.id + "@" + crypto.randomUUID(), report.id],
    },
    {
      sql: `INSERT INTO reports VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET
        generatedAt = excluded.generatedAt, responseCount = excluded.responseCount, data = excluded.data`,
      params: [report.id, report.surveyId, report.formId, report.generatedAt, report.responseCount, JSON.stringify(report.data)],
    },
  ]);
}

export async function reportHistory(id: string, version?: string) {
  const database = await db();
  if (version) {
    const row = await database.prepare("SELECT * FROM reports WHERE id = ?").get(id + "@" + version);
    if (!row) fail(404, "Report version no longer available.");
    return { ...row, data: JSON.parse(String(row.data)) };
  }
  return database.prepare(`SELECT id, generatedAt, responseCount FROM reports
    WHERE substr(id, 1, length(?) + 1) = ? || '@' ORDER BY generatedAt DESC`).all(id, id);
}
