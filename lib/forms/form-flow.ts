import type { Answer, Field } from "@/lib/types";
import { visibleFieldIds } from "@/lib/forms/conditions";

export function stepOf(field: Field) { return field.step || 1; }
export function stepsFor(fields: Field[]) { return Array.from(new Set(fields.map(stepOf))).sort((a, b) => a - b); }
export function visibleSteps(fields: Field[], answers: Record<string, Answer>) {
  const visible = visibleFieldIds(fields, answers);
  return stepsFor(fields.filter(field => !field.hidden && visible.has(field.id)));
}
export function fieldDefault(field: Field, openedAt: Date): Answer | undefined {
  if (field.defaultMode === "open_date") {
    const local = new Date(openedAt.getTime() - openedAt.getTimezoneOffset() * 60000).toISOString();
    return field.type === "date" ? local.slice(0, 10) : field.type === "datetime" ? local.slice(0, 16) : undefined;
  }
  return field.defaultValue;
}
export function initialAnswers(fields: Field[], openedAt = new Date()): Record<string, Answer> {
  const values: Record<string, Answer> = {};
  for (const field of fields) { const value = fieldDefault(field, openedAt); if (value !== undefined && value !== "" && (!Array.isArray(value) || value.length)) values[field.id] = value; }
  return reconcileAnswers(fields, values, openedAt);
}
export function reconcileAnswers(fields: Field[], answers: Record<string, Answer>, openedAt: Date, previous?: Record<string, Answer>): Record<string, Answer> {
  const next = { ...answers };
  // Hidden system values are always available to conditions.
  for (const field of fields) if (field.hidden) { const value = fieldDefault(field, openedAt); if (value !== undefined) next[field.id] = value; else delete next[field.id]; }
  const wasVisible = previous ? visibleFieldIds(fields, previous) : visibleFieldIds(fields, next);
  // A newly shown default can in turn reveal another defaulted question.
  for (let pass = 0; pass < fields.length; pass++) {
    const visible = visibleFieldIds(fields, next);
    let added = false;
    for (const field of fields) if (!field.hidden && visible.has(field.id) && !wasVisible.has(field.id) && next[field.id] === undefined) {
      const value = fieldDefault(field, openedAt);
      if (value !== undefined && value !== "" && (!Array.isArray(value) || value.length)) { next[field.id] = value; added = true; }
    }
    if (!added) break;
  }
  const visible = visibleFieldIds(fields, next);
  for (const field of fields) if (!field.hidden && !visible.has(field.id)) delete next[field.id];
  return next;
}
export function stepIssue(fields: Field[], answers: Record<string, Answer>, step: number) {
  const visible = visibleFieldIds(fields, answers);
  for (const f of fields) {
    if (f.hidden || stepOf(f) !== step || !visible.has(f.id)) continue;
    const value = answers[f.id];
    if (f.required && (value === undefined || value === "" || Array.isArray(value) && (!value.length || value.some(v => !v)))) return {id:f.id,message:`${f.label} is required.`};
    if (value && f.type === "date_range" && Array.isArray(value) && (value.length !== 2 || !value[0] || !value[1] || value[0] > value[1])) return {id:f.id,message:`Enter a valid date range for ${f.label}.`};
  }
  return undefined;
}
