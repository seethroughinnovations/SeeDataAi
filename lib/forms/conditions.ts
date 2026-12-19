import type { Answer, Condition, Field } from "@/lib/types";

export const operators = ["equals", "not_equals", "contains", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal", "is_empty", "is_answered"] as const;
const comparisons = ["greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"];
export function numericChoice(field: Field) {
  return ["select", "radio"].includes(field.type) && !!field.options?.length && field.options.every(o => o.trim() !== "" && Number.isFinite(Number(o)));
}
export function operatorsFor(field: Field) {
  if (["image", "images", "date_range", "geolocation"].includes(field.type)) return operators.filter(op => ["is_empty", "is_answered"].includes(op));
  return operators.filter(op => !(op === "contains" && !["checkbox", "text", "textarea", "email"].includes(field.type)) && !(comparisons.includes(op) && !["number", "rating", "date", "datetime"].includes(field.type) && !numericChoice(field)));
}
function matches(condition: Condition, value: Answer | undefined) {
  const empty = value === undefined || value === "" || (Array.isArray(value) && (value.length === 0 || value.every(v => v === "")));
  if (condition.operator === "is_empty") return empty;
  if (condition.operator === "is_answered") return !empty;
  if (empty) return false;
  const expected = condition.value ?? "";
  if (condition.operator === "contains") return Array.isArray(value) ? value.includes(expected) : String(value).includes(expected);
  if (condition.operator === "equals" || condition.operator === "not_equals") {
    const equal = Array.isArray(value) ? value.includes(expected) : String(value) === expected;
    return condition.operator === "equals" ? equal : !equal;
  }
  if (condition.operator === "greater_than") return condition.valueType === "date" ? String(value) > expected : Number(value) > Number(expected);
  if (condition.operator === "less_than") return condition.valueType === "date" ? String(value) < expected : Number(value) < Number(expected);
  if (condition.operator === "greater_than_or_equal") return condition.valueType === "date" ? String(value) >= expected : Number(value) >= Number(expected);
  return condition.valueType === "date" ? String(value) <= expected : Number(value) <= Number(expected);
}
export function visibleFieldIds(fields: Field[], answers: Record<string, Answer>): Set<string> {
  const byId = new Map(fields.map(f => [f.id, f]));
  const stepRules = new Map<number, NonNullable<Field["stepVisibility"]>>();
  for (const field of fields) if (field.stepVisibility) stepRules.set(field.step || 1, field.stepVisibility);
  const memo = new Map<string, boolean>();
  const visiting = new Set<string>();
  function visible(id: string): boolean {
    if (memo.has(id)) return memo.get(id)!;
    const field = byId.get(id);
    if (!field || visiting.has(id)) return false;
    visiting.add(id);
    function evaluate(rule: Field["visibility"]): boolean {
      if (!rule) return true;
      const results = rule.conditions.map(c => visible(c.fieldId) && matches({ ...c, valueType: ["date", "datetime"].includes(byId.get(c.fieldId)?.type || "") ? "date" : undefined }, answers[c.fieldId]));
      return results.length > 0 && (rule.match === "all" ? results.every(Boolean) : results.some(Boolean));
    }
    const result = field.hidden || (evaluate(stepRules.get(field.step || 1)) && evaluate(field.visibility));
    visiting.delete(id); memo.set(id, result); return result;
  }
  return new Set(fields.filter(f => visible(f.id)).map(f => f.id));
}
function conditionErrorsForRule(fields: Field[], pseudo: Field): string[] {
  return conditionErrors([...fields.map(field => ({ ...field, visibility: undefined, stepVisibility: undefined })), pseudo]);
}
export function conditionErrors(fields: Field[]): string[] {
  const byId = new Map(fields.map(f => [f.id, f]));
  const errors: string[] = [];
  for (const field of fields) for (const c of field.visibility?.conditions || []) {
    const source = byId.get(c.fieldId);
    if (!source || source.id === field.id) { errors.push(`${field.label}: choose another existing question.`); continue; }
    if (!operatorsFor(source).includes(c.operator)) errors.push(`${field.label}: operator is incompatible with ${source.label}.`);
    if (!["is_empty", "is_answered"].includes(c.operator)) {
      if (!c.value?.trim()) errors.push(`${field.label}: enter a comparison value.`);
      else if (["select", "radio", "checkbox"].includes(source.type) && !comparisons.includes(c.operator) && !source.options?.includes(c.value)) errors.push(`${field.label}: select an existing option for ${source.label}.`);
      else if ((["number", "rating"].includes(source.type) || (numericChoice(source) && comparisons.includes(c.operator))) && (!Number.isFinite(Number(c.value)) || (source.type === "rating" && (!Number.isInteger(Number(c.value)) || Number(c.value) < 1 || Number(c.value) > 5)))) errors.push(`${field.label}: enter a valid number for ${source.label}.`);
      else if (source.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(c.value)) errors.push(`${field.label}: enter a valid date.`);
    }
  }
  const ruleSteps = new Set<number>();
  for (const field of fields) if (field.stepVisibility) {
    const step = field.step || 1;
    if (ruleSteps.has(step)) errors.push(`Step ${step}: only one visibility rule is allowed.`);
    ruleSteps.add(step);
    const pseudo: Field = { id: `__step_${step}`, label: `Step ${step}`, type: "text", required: false, visibility: field.stepVisibility };
    errors.push(...conditionErrorsForRule(fields, pseudo));
    for (const condition of field.stepVisibility.conditions) {
      const source = byId.get(condition.fieldId);
      if (source && !source.hidden && (source.step || 1) >= step) errors.push(`Step ${step}: choose a question from an earlier step.`);
    }
  }
  const visiting = new Set<string>(), done = new Set<string>();
  function visit(id: string): boolean {
    if (visiting.has(id)) return true;
    if (done.has(id)) return false;
    visiting.add(id);
    for (const c of byId.get(id)?.visibility?.conditions || []) if (byId.has(c.fieldId) && visit(c.fieldId)) return true;
    visiting.delete(id); done.add(id); return false;
  }
  if (fields.some(f => visit(f.id))) errors.push("Conditional rules cannot depend on each other in a loop.");
  return errors;
}
