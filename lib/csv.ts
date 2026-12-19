import { fieldTypes, type Field, type FieldType, type Form } from "./types";

const MAX_CSV_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_ROWS = 500;

export type CsvValidation = {
  ok: boolean;
  headers: string[];
  rowCount: number;
  matched: string[];
  missing: string[];
  extra: string[];
  summary: string;
  details: string[];
};

function makeField(partial: Partial<Field> & Pick<Field, "label" | "type" | "required">): Field {
  return { id: "q_" + crypto.randomUUID(), options: ["Option 1", "Option 2"], ...partial };
}

export function escapeCsv(value: unknown) {
  let text = String(value ?? "");
  if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (quoted) {
      if (ch === '"' && next === '"') { cell += '"'; i++; continue; }
      if (ch === '"') { quoted = false; continue; }
      cell += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === ",") { row.push(cell); cell = ""; continue; }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell); cell = "";
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

export function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function headersOnlyCsv(headers: string[]) {
  return headers.map(escapeCsv).join(",") + "\n";
}

export function formDefinitionSampleHeaders() {
  return ["Label", "Type", "Required", "Options"];
}

export function formDefinitionSampleCsv() {
  return headersOnlyCsv(formDefinitionSampleHeaders());
}

export function surveyImportSampleHeaders() {
  return ["Full name", "Work email", "Satisfaction", "Comments"];
}

export function surveyImportSampleCsv() {
  return headersOnlyCsv(surveyImportSampleHeaders());
}

export function responseSampleHeaders(form: Form) {
  return ["Response ID", "Submitted At", ...form.fields.map(f => f.label)];
}

export function responseSampleCsv(form: Form) {
  return headersOnlyCsv(responseSampleHeaders(form));
}

export function dataSourceSampleCsv(fields: { label: string }[]) {
  return headersOnlyCsv(fields.map(field => field.label));
}

export async function readCsvFile(file: File) {
  if (!file.name.toLowerCase().endsWith(".csv") && file.type && file.type !== "text/csv" && file.type !== "application/vnd.ms-excel") {
    throw new Error("Choose a .csv file.");
  }
  if (file.size > MAX_CSV_BYTES) throw new Error("CSV must be under 2 MB.");
  const text = await file.text();
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  if (!rows.length) throw new Error("CSV is empty.");
  if (rows.length - 1 > MAX_IMPORT_ROWS) throw new Error(`CSV can include at most ${MAX_IMPORT_ROWS} data rows.`);
  return rows;
}

function normalizeHeader(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function parseType(value: string): FieldType {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, "_");
  const aliases: Record<string, FieldType> = {
    short_text: "text",
    long_text: "textarea",
    dropdown: "select",
    multiple_choice: "radio",
    checkboxes: "checkbox",
  };
  const type = aliases[normalized] || normalized;
  if (!(fieldTypes as readonly string[]).includes(type)) throw new Error(`Unknown field type “${value}”.`);
  return type as FieldType;
}

export function validateFormDefinitionCsv(rows: string[][]): CsvValidation {
  const headers = rows[0].map(h => h.trim()).filter(Boolean);
  const normalized = headers.map(normalizeHeader);
  const labelIndex = normalized.findIndex(h => h === "label" || h === "question");
  const typeIndex = normalized.findIndex(h => h === "type");
  const details: string[] = [];
  const matched: string[] = [];
  const missing: string[] = [];
  const expected = formDefinitionSampleHeaders();

  for (const name of expected) {
    if (normalized.includes(normalizeHeader(name))) matched.push(name);
    else if (name === "Label" || name === "Type") missing.push(name);
  }

  const extra = headers.filter(h => !expected.some(e => normalizeHeader(e) === normalizeHeader(h)));
  const dataRows = rows.slice(1).filter(row => row.some(cell => cell.trim()));

  if (labelIndex < 0 && typeIndex < 0) {
    // Treat first row as question labels (header-as-fields mode)
    if (!headers.length) {
      return {
        ok: false,
        headers,
        rowCount: 0,
        matched: [],
        missing: ["Label"],
        extra: [],
        summary: "CSV needs a header row.",
        details: ["Add a Label column, or use question labels as the header row."],
      };
    }
    return {
      ok: true,
      headers,
      rowCount: headers.length,
      matched: headers,
      missing: [],
      extra: [],
      summary: `${headers.length} question headers ready to import.`,
      details: ["Using header row as question labels (text fields)."],
    };
  }

  if (labelIndex < 0) {
    return {
      ok: false,
      headers,
      rowCount: dataRows.length,
      matched,
      missing: ["Label"],
      extra,
      summary: "Missing required Label header.",
      details: ["Include a Label (or Question) column."],
    };
  }

  matched.push(headers[labelIndex] || "Label");
  if (typeIndex >= 0) matched.push(headers[typeIndex] || "Type");

  const typeErrors: string[] = [];
  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    const label = (row[labelIndex] || "").trim();
    if (!label) {
      details.push(`Row ${i + 2}: missing label.`);
      continue;
    }
    if (typeIndex >= 0 && (row[typeIndex] || "").trim()) {
      try { parseType(row[typeIndex]); }
      catch (e) { typeErrors.push(`Row ${i + 2}: ${e instanceof Error ? e.message : "invalid type"}`); }
    }
  }

  const emptyLabels = details.length;
  const ok = dataRows.length > 0 && emptyLabels === 0 && typeErrors.length === 0;
  return {
    ok,
    headers,
    rowCount: dataRows.length,
    matched: [...new Set(matched)],
    missing,
    extra,
    summary: ok
      ? `${dataRows.length} question${dataRows.length === 1 ? "" : "s"} validated.`
      : typeErrors[0] || details[0] || "Fix CSV headers before import.",
    details: [...details, ...typeErrors].slice(0, 6),
  };
}

export function validateResponseCsv(form: Form, rows: string[][]): CsvValidation {
  const headers = rows[0].map(h => h.trim()).filter(Boolean);
  const normalized = headers.map(normalizeHeader);
  const fieldLabels = form.fields.map(f => f.label);
  const matched = fieldLabels.filter(label => normalized.includes(normalizeHeader(label)));
  const missing = fieldLabels.filter(label => !normalized.includes(normalizeHeader(label)));
  const known = new Set([
    "response id",
    "submitted at",
    ...fieldLabels.map(normalizeHeader),
  ]);
  const extra = headers.filter(h => !known.has(normalizeHeader(h)));
  const dataRows = rows.slice(1).filter(row => row.some(cell => cell.trim()));
  const details: string[] = [];

  if (!matched.length) {
    return {
      ok: false,
      headers,
      rowCount: dataRows.length,
      matched,
      missing,
      extra,
      summary: "No headers match this form’s questions.",
      details: ["Use the sample header row so column names match question labels."],
    };
  }

  if (!dataRows.length) {
    return {
      ok: false,
      headers,
      rowCount: 0,
      matched,
      missing,
      extra,
      summary: "CSV has headers but no data rows.",
      details: ["Add at least one response row under the header."],
    };
  }

  try {
    responseRowsFromCsv(form, rows);
  } catch (e) {
    details.push(e instanceof Error ? e.message : "Invalid response rows.");
  }

  const ok = details.length === 0;
  return {
    ok,
    headers,
    rowCount: dataRows.length,
    matched,
    missing,
    extra,
    summary: ok
      ? `${dataRows.length} row${dataRows.length === 1 ? "" : "s"} · ${matched.length}/${fieldLabels.length} questions matched.`
      : details[0] || "Fix CSV before import.",
    details: [
      ...details,
      ...(missing.length ? [`Missing: ${missing.slice(0, 4).join(", ")}${missing.length > 4 ? "…" : ""}`] : []),
      ...(extra.length ? [`Extra columns ignored: ${extra.slice(0, 3).join(", ")}${extra.length > 3 ? "…" : ""}`] : []),
    ].slice(0, 6),
  };
}

const META_HEADERS = new Set(["response id", "submitted at"]);

function isFormDefinitionCsv(rows: string[][]) {
  const headers = rows[0].map(normalizeHeader);
  return headers.includes("label") || headers.includes("question");
}

function inferFieldType(label: string, values: string[]): FieldType {
  const filled = values.map(value => value.trim()).filter(Boolean);
  if (!filled.length) {
    if (/\bemail\b/i.test(label)) return "email";
    if (/\b(phone|mobile|tel)\b/i.test(label)) return "phone";
    if (/\b(comment|comments|feedback|notes|message)\b/i.test(label)) return "textarea";
    return "text";
  }
  if (filled.every(value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) return "email";
  if (filled.every(value => /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))) return "datetime";
  if (filled.every(value => /^\d{4}-\d{2}-\d{2}$/.test(value) || /^\d{4}-\d{2}-\d{2}T/.test(value))) {
    return filled.some(value => value.includes("T")) ? "datetime" : "date";
  }
  if (filled.every(value => Number.isFinite(Number(value)))) return "number";
  if (filled.some(value => value.length > 80)) return "textarea";
  return "text";
}

export function fieldsFromDataCsv(rows: string[][]): Field[] {
  if (!rows.length) throw new Error("CSV is empty.");
  const headers = rows[0].map(header => header.trim());
  if (headers.some(label => !label)) throw new Error("Column headers cannot be empty.");
  const questions = headers
    .map((label, index) => ({ label, index }))
    .filter(({ label }) => !META_HEADERS.has(normalizeHeader(label)));
  if (!questions.length) throw new Error("CSV needs at least one question column.");
  if (questions.length > 200) throw new Error("CSV can include at most 200 questions.");
  const seen = new Set<string>();
  return questions.map(({ label, index }) => {
    const key = normalizeHeader(label);
    if (seen.has(key)) throw new Error(`Duplicate column “${label}”.`);
    seen.add(key);
    return makeField({
      label,
      type: inferFieldType(label, rows.slice(1).map(row => row[index] || "")),
      required: false,
      options: undefined,
    });
  });
}

export function parseDataSourceCsv(rows: string[][], title = "Imported data") {
  if (!rows.length) throw new Error("CSV is empty.");
  if (isFormDefinitionCsv(rows)) {
    throw new Error("This CSV defines form questions. Import it as a form.");
  }
  const fields = fieldsFromDataCsv(rows);
  const form = { id: "", surveyId: "", title, description: "", fields, createdAt: "", version: 0 } as Form;
  const imported = responseRowsFromCsv(form, rows).filter(row => Object.keys(row.answers).length);
  return {
    title: title.trim().slice(0, 200) || "Imported data",
    fields,
    rows: imported,
  };
}

export function parseSurveyCsv(rows: string[][], title = "Imported form") {
  if (!rows.length) throw new Error("CSV is empty.");
  if (isFormDefinitionCsv(rows)) {
    return {
      title: title.trim().slice(0, 200) || "Imported form",
      fields: fieldsFromCsv(rows),
      rows: [] as ReturnType<typeof responseRowsFromCsv>,
    };
  }
  const fields = fieldsFromDataCsv(rows);
  const form = { id: "", surveyId: "", title, description: "", fields, createdAt: "", version: 0 } as Form;
  const imported = responseRowsFromCsv(form, rows).filter(row => Object.keys(row.answers).length);
  return {
    title: title.trim().slice(0, 200) || "Imported form",
    fields,
    rows: imported,
  };
}

export function fieldsFromCsv(rows: string[][]): Field[] {
  const validation = validateFormDefinitionCsv(rows);
  if (!validation.ok) throw new Error(validation.summary);

  const headers = rows[0].map(normalizeHeader);
  const labelIndex = headers.findIndex(h => h === "label" || h === "question");
  const typeIndex = headers.findIndex(h => h === "type");
  const requiredIndex = headers.findIndex(h => h === "required");
  const optionsIndex = headers.findIndex(h => h === "options" || h === "choices");

  if (labelIndex >= 0) {
    const fields = rows.slice(1).map(row => {
      const label = (row[labelIndex] || "").trim();
      if (!label) throw new Error("Every row needs a Label.");
      const type = typeIndex >= 0 ? parseType(row[typeIndex] || "text") : "text";
      const required = requiredIndex >= 0 ? /^(1|true|yes|y)$/i.test((row[requiredIndex] || "").trim()) : false;
      const options = optionsIndex >= 0
        ? (row[optionsIndex] || "").split(/[;|]/).map(o => o.trim()).filter(Boolean)
        : undefined;
      return makeField({
        label,
        type,
        required,
        options: ["select", "radio", "checkbox"].includes(type)
          ? (options?.length ? options : ["Option 1", "Option 2"])
          : undefined,
      });
    });
    if (!fields.length) throw new Error("Add at least one question row.");
    return fields;
  }

  return rows[0].map(label => {
    const trimmed = label.trim();
    if (!trimmed) throw new Error("Column headers cannot be empty.");
    return makeField({ label: trimmed, type: "text", required: false, options: undefined });
  });
}

export function responseRowsFromCsv(form: Form, rows: string[][]) {
  const headers = rows[0].map(h => h.trim());
  const submittedIndex = headers.findIndex(h => normalizeHeader(h) === "submitted at");
  const idIndex = headers.findIndex(h => normalizeHeader(h) === "response id");
  const fieldIndexes = form.fields.map(field => {
    const index = headers.findIndex(h => normalizeHeader(h) === normalizeHeader(field.label));
    return { field, index };
  });
  if (fieldIndexes.every(({ index }) => index < 0)) {
    throw new Error("CSV headers must match the form question labels.");
  }
  return rows.slice(1).map((row, rowIndex) => {
    const answers: Record<string, string | number | string[]> = {};
    for (const { field, index } of fieldIndexes) {
      if (index < 0) continue;
      if (field.type === "image" || field.type === "images") continue;
      const raw = (row[index] || "").trim();
      if (!raw) continue;
      if (field.type === "checkbox" || field.type === "date_range") answers[field.id] = raw.split(/[;|]/).map(v => v.trim()).filter(Boolean);
      else if (field.type === "rating" || field.type === "number") {
        const number = Number(raw);
        if (!Number.isFinite(number)) throw new Error(`Row ${rowIndex + 2}: invalid number for “${field.label}”.`);
        answers[field.id] = number;
      } else answers[field.id] = raw;
    }
    return {
      submittedAt: submittedIndex >= 0 ? (row[submittedIndex] || "").trim() || undefined : undefined,
      id: idIndex >= 0 ? (row[idIndex] || "").trim() || undefined : undefined,
      answers,
    };
  });
}

export { MAX_CSV_BYTES };
