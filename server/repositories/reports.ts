import { db } from "@/server/db";
import type { Report } from "@/lib/types";

export function saveReport(report: Report) {
  db().prepare(`INSERT INTO reports VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET
    generatedAt = excluded.generatedAt, responseCount = excluded.responseCount, data = excluded.data`)
    .run(report.id, report.surveyId, report.formId, report.generatedAt, report.responseCount, JSON.stringify(report.data));
}
