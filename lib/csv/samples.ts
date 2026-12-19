import type { Form } from "@/lib/types";
import { escapeCsv, formDefinitionSampleHeaders } from "./parse";

export function headersOnlyCsv(headers: string[]) {
  return headers.map(escapeCsv).join(",") + "\n";
}

export { formDefinitionSampleHeaders };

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
