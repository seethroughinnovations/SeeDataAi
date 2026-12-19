import type { Field, Form, InferentialBrief, InferentialFieldChoice, InferentialSuggestion } from "@/lib/types";

const SKIP_TYPES = new Set(["image", "images", "email", "phone", "geolocation"]);

export function inferentialFieldKey(formId: string, fieldId: string) {
  return `${formId}:${fieldId}`;
}

function isNumeric(field: Field) {
  return field.type === "number" || field.type === "rating";
}

function isCategory(field: Field) {
  return field.type === "select" || field.type === "radio" || field.type === "checkbox";
}

function choice(form: Pick<Form, "id" | "title" | "fields">, field: Field, multi: boolean): InferentialFieldChoice {
  return {
    key: inferentialFieldKey(form.id, field.id),
    label: multi ? `${form.title}: ${field.label}` : field.label,
    type: field.type,
    kind: isNumeric(field) ? "numeric" : "category",
  };
}

export function inferentialFieldChoices(forms: Pick<Form, "id" | "title" | "fields">[]) {
  const multi = forms.length > 1;
  const all: InferentialFieldChoice[] = [];
  for (const form of forms) {
    for (const field of form.fields) {
      if (field.hidden || SKIP_TYPES.has(field.type)) continue;
      if (!isNumeric(field) && !isCategory(field)) continue;
      all.push(choice(form, field, multi));
    }
  }
  const numeric = all.filter(item => item.kind === "numeric");
  const category = all.filter(item => item.kind === "category");
  return {
    all,
    outcomes: [...numeric, ...category],
    compareWith: [...category, ...numeric],
  };
}

export function matchInferentialKeys(choices: InferentialFieldChoice[], values: string[] | undefined) {
  if (!values?.length) return [];
  const byKey = new Map(choices.map(item => [item.key.toLowerCase(), item]));
  const byLabel = new Map(choices.map(item => [item.label.toLowerCase(), item]));
  const keys: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    if (!value) continue;
    const lower = value.toLowerCase();
    const hit = byKey.get(lower)
      || byLabel.get(lower)
      || choices.find(item => item.label.toLowerCase().includes(lower) || lower.includes(item.label.toLowerCase()));
    if (hit && !keys.includes(hit.key)) keys.push(hit.key);
  }
  return keys;
}

export function suggestInferentialObjectives(surveyName: string, fields: InferentialFieldChoice[]): InferentialSuggestion[] {
  const rating = fields.find(item => item.type === "rating");
  const group = fields.find(item => item.kind === "category");
  const numeric = fields.filter(item => item.kind === "numeric");
  const suggestions: InferentialSuggestion[] = [
    {
      id: "obj-groups",
      label: group ? `See whether results differ by ${group.label}` : "See whether results differ across groups",
      detail: "Compare outcomes between respondent groups.",
      objective: group ? `Test whether key outcomes differ across ${group.label}.` : `Test whether key outcomes in ${surveyName} differ across respondent groups.`,
    },
    {
      id: "obj-outcome",
      label: rating ? `Understand what is associated with ${rating.label}` : "Find what is associated with the main outcome",
      detail: "Focus the tests on one primary result.",
      objective: rating ? `Identify which variables are associated with ${rating.label}.` : `Identify which recorded variables are associated with the main outcome in ${surveyName}.`,
    },
  ];
  if (numeric.length >= 2) {
    suggestions.push({
      id: "obj-relate",
      label: `Check whether ${numeric[0].label} relates to ${numeric[1].label}`,
      detail: "Look for a relationship between two numeric answers.",
      objective: `Test whether ${numeric[0].label} is associated with ${numeric[1].label}.`,
    });
  }
  suggestions.push({
    id: "obj-decision",
    label: "Gather evidence for a programme or business decision",
    detail: "Keep the analysis tied to a practical question.",
    objective: `Provide statistical evidence from ${surveyName} to support a programme or business decision.`,
  });
  return suggestions.slice(0, 4);
}

export function suggestInferentialComparisons(fields: { outcomes: InferentialFieldChoice[]; compareWith: InferentialFieldChoice[] }): InferentialSuggestion[] {
  const outcomes = fields.outcomes.filter(item => item.kind === "numeric").slice(0, 3);
  const groups = fields.compareWith.filter(item => item.kind === "category").slice(0, 4);
  const numerics = fields.compareWith.filter(item => item.kind === "numeric");
  const suggestions: InferentialSuggestion[] = [];
  for (const outcome of outcomes) {
    for (const group of groups.slice(0, 2)) {
      if (group.key === outcome.key) continue;
      suggestions.push({
        id: `cmp-${outcome.key}-${group.key}`,
        label: `${outcome.label} vs ${group.label}`,
        detail: `Compare ${outcome.label} across ${group.label}.`,
        outcomeKeys: [outcome.key],
        compareWithKeys: [group.key],
      });
    }
    if (groups.length >= 2 && groups[0].key !== outcome.key && groups[1].key !== outcome.key) {
      suggestions.push({
        id: `cmp-${outcome.key}-multi`,
        label: `${outcome.label} vs ${groups[0].label} and ${groups[1].label}`,
        detail: "Compare one outcome with more than one grouping variable.",
        outcomeKeys: [outcome.key],
        compareWithKeys: [groups[0].key, groups[1].key],
      });
    }
    const other = numerics.find(item => item.key !== outcome.key);
    if (other) {
      suggestions.push({
        id: `cmp-${outcome.key}-${other.key}`,
        label: `${outcome.label} vs ${other.label}`,
        detail: "Test whether the two numeric answers are related.",
        outcomeKeys: [outcome.key],
        compareWithKeys: [other.key],
      });
    }
  }
  const seen = new Set<string>();
  return suggestions.filter(item => {
    if (seen.has(item.label)) return false;
    seen.add(item.label);
    return true;
  }).slice(0, 6);
}

export function briefIsComplete(brief: Partial<InferentialBrief> | undefined): brief is InferentialBrief {
  return Boolean(brief?.objective?.trim() && brief.outcomeKeys?.length && brief.compareWithKeys?.length);
}
