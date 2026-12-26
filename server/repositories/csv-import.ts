import { ROW_LIMIT } from "@/lib/row-limit";
import { batch, type BatchStatement } from "@/server/db";
import { fail } from "@/server/errors";

export async function appendCsv(table: "responses" | "data_rows", target: string, rows: BatchStatement[]) {
  if (!rows.length) return;
  const column = table === "responses" ? "formId" : "sourceId";
  // Inside one atomic batch, admit the whole upload on the first insert.
  // Subsequent inserts depend on that freshly generated UUID.
  const firstId = rows[0].params![0];
  const results = await batch(rows.map(({ params = [] }, index) => ({
    sql: `INSERT INTO ${table} SELECT ${params.map(() => "?").join(", ")} WHERE ` +
      (index === 0 ? `(SELECT COUNT(*) FROM ${table} WHERE ${column} = ?) <= ?`
        : `EXISTS (SELECT 1 FROM ${table} WHERE id = ?)`),
    params: [...params, ...(index === 0 ? [target, ROW_LIMIT - rows.length] : [firstId])],
  })));
  if (!results[0].changes) fail(400, `This upload would exceed ${ROW_LIMIT} rows including existing records. No rows were added.`);
}
