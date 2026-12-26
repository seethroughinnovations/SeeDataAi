import type { Answer, Field, GeneralBrief, GeneralVariableType } from "@/lib/types";

export interface GeneralFormInput {
  id: string;
  title: string;
  fields: Field[];
  samples: { id?: string; submittedAt: string; answers: Record<string, Answer> }[];
}

export interface GeneralDataset {
  totalRecorded?: number;
  importedForms?: string[];
  surveyName: string;
  surveyDescription: string;
  forms: GeneralFormInput[];
  brief?: GeneralBrief;
}

export interface GeneralVariable {
  key: string;
  formId: string;
  label: string;
  question: string;
  fieldType: Field["type"];
  type: GeneralVariableType;
  options: string[];
  /** Text of each answer, null when blank. Arrays are joined with commas. */
  text: (string | null)[];
  /** Numeric value of each answer, null when blank or not numeric. */
  numbers: (number | null)[];
  /** Selected options for multi-select answers. */
  selections: string[][];
  distinct: number;
  grouping: boolean;
}

export interface GeneralRow {
  id: string;
  formId: string;
  submittedAt: string;
  answers: Record<string, Answer>;
}

export const TYPE_LABELS: Record<GeneralVariableType, string> = {
  categorical: "Categorical variable",
  continuous: "Continuous variable",
  rating: "Rating (1-5)",
  multiselect: "Multi-select",
  opentext: "Open text",
  id: "ID or unique text",
  empty: "Empty",
  date: "Date",
  other: "Other text",
};

const NAME_RE = /\b(name|email|e-mail|phone|mobile|address)\b/i;
const ID_LABEL_RE = /(^|[_\s-])(id|code|uuid)($|[_\s-])|\bid$/i;

export function blank(value: Answer | undefined) {
  if (value === undefined || value === null) return true;
  if (Array.isArray(value)) return value.length === 0 || value.every(item => !String(item).trim());
  return String(value).trim() === "";
}

export function answerText(value: Answer | undefined): string | null {
  if (blank(value)) return null;
  if (Array.isArray(value)) return value.map(item => String(item).trim()).filter(Boolean).join(", ");
  return String(value).trim();
}

export function answerNumber(value: Answer | undefined): number | null {
  if (blank(value) || Array.isArray(value)) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value).trim().replace(/,/g, "");
  return text !== "" && Number.isFinite(Number(text)) ? Number(text) : null;
}

function isDateText(value: string) {
  return /^\d{4}-\d{2}-\d{2}(?:[T\s].*)?$/.test(value) || /^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/.test(value);
}

export function detectType(field: Field, values: (Answer | undefined)[], imported: boolean): GeneralVariableType {
  const filled = values.filter(value => !blank(value));
  if (!filled.length) return "empty";
  if (field.type === "image" || field.type === "images" || field.type === "geolocation" || field.type === "location") return "other";
  if (field.type === "email" || field.type === "phone") return "id";
  if (field.type === "date" || field.type === "datetime" || field.type === "date_range") return "date";
  if (NAME_RE.test(field.label) && field.type !== "textarea") return "id";
  if (ID_LABEL_RE.test(field.label.trim())) return "id";

  const texts = filled.map(value => answerText(value) || "");
  const distinct = new Set(texts.map(value => value.toLowerCase())).size;
  const numeric = filled.map(answerNumber);
  const numericShare = numeric.filter(value => value !== null).length / filled.length;
  const numbers = numeric.filter((value): value is number => value !== null);

  if (!imported) {
    if (field.type === "checkbox") return "multiselect";
    if (field.type === "select" || field.type === "radio") return "categorical";
    if (field.type === "rating") {
      if (numbers.length && numbers.every(value => Number.isInteger(value) && value >= 1 && value <= 5)) return "rating";
      return "continuous";
    }
    if (field.type === "number") {
      if (numbers.length && numbers.every(value => Number.isInteger(value) && value >= 1 && value <= 5) && new Set(numbers).size >= 3) return "rating";
      return "continuous";
    }
    if (field.type === "textarea") return "opentext";
  } else {
    if (field.type === "checkbox" || filled.some(Array.isArray)) return "multiselect";
  }

  // Template order for text columns and imported data (B1).
  // Template B1: whole numbers from 1 to 5 are a rating scale.
  if (numericShare >= 0.9 && numbers.length && numbers.every(Number.isInteger) && Math.min(...numbers) >= 1 && Math.max(...numbers) <= 5) return "rating";
  if (numericShare >= 0.9) return "continuous";
  const commaShare = texts.filter(value => value.includes(",")).length / texts.length;
  const averageLength = texts.reduce((sum, value) => sum + value.length, 0) / texts.length;
  if (commaShare >= 0.3 && distinct < 0.5 * texts.length && averageLength < 80) return "multiselect";
  if (texts.every(isDateText)) return "date";
  if (averageLength >= 20) return "opentext";
  if (distinct >= 2 && distinct <= 12) return "categorical";
  if (distinct === texts.length) return "id";
  if (distinct > 12 && distinct < 0.5 * texts.length) return "categorical";
  if (distinct === 1) return "categorical";
  return "other";
}

export function collectRows(dataset: GeneralDataset): GeneralRow[] {
  const rows: GeneralRow[] = [];
  for (const form of dataset.forms) {
    form.samples.forEach((sample, index) => {
      const answers = sample.answers || {};
      if (Object.values(answers).every(value => blank(value))) return;
      rows.push({ id: sample.id || `${form.id}:${index}`, formId: form.id, submittedAt: sample.submittedAt, answers });
    });
  }
  return rows;
}

export function buildVariables(dataset: GeneralDataset, rows: GeneralRow[], importedForms: Set<string>): GeneralVariable[] {
  const variables: GeneralVariable[] = [];
  const labels = dataset.forms.flatMap(form => form.fields.filter(field => !field.hidden).map(field => field.label));
  for (const form of dataset.forms) {
    for (const field of form.fields) {
      if (field.hidden) continue;
      const values = rows.map(row => (row.formId === form.id ? row.answers[field.id] : undefined));
      const ownValues = rows.filter(row => row.formId === form.id).map(row => row.answers[field.id]);
      const type = detectType(field, ownValues, importedForms.has(form.id));
      const text = values.map(answerText);
      const selections = values.map((value, index) => {
        if (blank(value)) return [];
        if (Array.isArray(value)) return value.map(item => String(item).trim()).filter(Boolean);
        if (type === "multiselect") return (text[index] || "").split(/\s*[,;|]\s*/).map(item => item.trim()).filter(Boolean);
        return text[index] ? [text[index] as string] : [];
      });
      const distinct = new Set(text.filter((value): value is string => value !== null).map(value => value.toLowerCase())).size;
      const numbers = values.map(answerNumber);
      const numericDistinct = new Set(numbers.filter((value): value is number => value !== null)).size;
      const grouping = type === "categorical"
        || (type === "rating")
        || (type === "continuous" && numericDistinct >= 2 && numericDistinct <= 6 && numbers.every(value => value === null || Number.isInteger(value)));
      variables.push({
        key: `${form.id}:${field.id}`,
        formId: form.id,
        label: labels.indexOf(field.label) !== labels.lastIndexOf(field.label) ? `${field.label} (sample ${dataset.forms.indexOf(form) + 1})` : field.label,
        question: field.label,
        fieldType: field.type,
        type,
        options: field.options || [],
        text,
        numbers,
        selections,
        distinct,
        grouping,
      });
    }
  }
  return variables;
}

export function isNumericVariable(variable: GeneralVariable) {
  return variable.type === "continuous" || variable.type === "rating";
}

export function isCategoryVariable(variable: GeneralVariable) {
  return variable.type === "categorical" || variable.type === "rating" || (variable.type === "continuous" && variable.grouping);
}

export function categoryValue(variable: GeneralVariable, index: number) {
  if (variable.type === "continuous" || variable.type === "rating") {
    const value = variable.numbers[index];
    return value === null ? variable.text[index] : String(value);
  }
  return variable.text[index];
}

export function categoryOrder(variable: GeneralVariable, labels: string[]) {
  if (variable.options.length && variable.type !== "continuous") {
    const known = variable.options.filter(option => labels.some(label => label.toLowerCase() === option.toLowerCase()));
    const rest = labels.filter(label => !variable.options.some(option => option.toLowerCase() === label.toLowerCase()));
    if (variable.type === "rating" || labels.every(label => Number.isFinite(Number(label)))) {
      return [...labels].sort((a, b) => Number(a) - Number(b));
    }
    return [...known.map(option => labels.find(label => label.toLowerCase() === option.toLowerCase()) || option), ...rest];
  }
  if (labels.every(label => Number.isFinite(Number(label)))) return [...labels].sort((a, b) => Number(a) - Number(b));
  return labels;
}

export function comparable(variable: GeneralVariable) {
  return ["categorical", "continuous", "rating", "multiselect"].includes(variable.type);
}

export const PRE_RE = /(^|[_\s-])(pre|before|baseline|wave\s*1|t1)($|[_\s-])/i;
export const POST_RE = /(^|[_\s-])(post|after|endline|follow[-\s]?up|wave\s*2|t2)($|[_\s-])/i;

export function pairStem(label: string, pattern: RegExp) {
  return label.replace(pattern, " ").replace(/[:\-_]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}
