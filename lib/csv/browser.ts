import { ROW_LIMIT } from "../row-limit";
import { parseCsv } from "./parse";

const MAX_CSV_BYTES = 2 * 1024 * 1024;


export function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export async function readCsvFile(file: File) {
  if (!file.name.toLowerCase().endsWith(".csv") && file.type && file.type !== "text/csv" && file.type !== "application/vnd.ms-excel") {
    throw new Error("Choose a .csv file.");
  }
  if (file.size > MAX_CSV_BYTES) throw new Error("CSV must be under 2 MB.");
  const text = await file.text();
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  if (!rows.length) throw new Error("CSV is empty.");
  if (rows.length - 1 > ROW_LIMIT) throw new Error(`CSV can include at most ${ROW_LIMIT} data rows.`);
  return rows;
}

export { MAX_CSV_BYTES };
