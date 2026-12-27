import type { GeneralAnalysisType, GeneralBrief, GeneralCalculationPlan, GeneralPlannedAnalysis } from "@/lib/types";
import { briefComparisons } from "@/lib/reports/general-brief";
import { DESCRIBE_TYPES } from "@/lib/reports/general-describe";
import { POST_RE, PRE_RE, comparable, isCategoryVariable, isNumericVariable, pairStem, type GeneralVariable } from "./dataset";

export const ANALYSIS_TYPES: GeneralAnalysisType[] = [
  "categorical", "continuous", "multiselect", "agreement", "reliability",
  "compare", "crosstab", "paired", "correlation", "themes", "themes_by_group",
];

export function findPrePostPairs(variables: GeneralVariable[]) {
  const numeric = variables.filter(variable => isNumericVariable(variable));
  const pairs: { pre: GeneralVariable; post: GeneralVariable }[] = [];
  for (const pre of numeric) {
    if (!PRE_RE.test(pre.label)) continue;
    const stem = pairStem(pre.label, PRE_RE);
    const post = numeric.find(candidate => candidate !== pre && candidate.formId === pre.formId && POST_RE.test(candidate.label) && pairStem(candidate.label, POST_RE) === stem);
    if (post) pairs.push({ pre, post });
  }
  return pairs;
}

export function comparisonKind(a: GeneralVariable, b: GeneralVariable, selectedPairIsPrePost: boolean): GeneralAnalysisType | null {
  if (a.formId !== b.formId || a.key === b.key) return null;
  if (selectedPairIsPrePost && isNumericVariable(a) && isNumericVariable(b)) return "paired";
  if (a.type === "multiselect" || b.type === "multiselect") {
    const other = a.type === "multiselect" ? b : a;
    return other.type === "categorical" || other.type === "rating" || (other.type === "continuous" && other.grouping) ? "crosstab" : null;
  }
  const codedGroup = (variable: GeneralVariable) => variable.type === "continuous" && variable.grouping;
  if (isNumericVariable(a) && isNumericVariable(b)) {
    // A number-coded category with few values can group the other numeric variable.
    if (codedGroup(b) && !codedGroup(a)) return "compare";
    if (codedGroup(a) && !codedGroup(b)) return "compare";
    if (codedGroup(a) && codedGroup(b)) return "crosstab";
    return "correlation";
  }
  if (isNumericVariable(a) && b.type === "categorical") return "compare";
  if (isNumericVariable(b) && a.type === "categorical") return "compare";
  if (a.type === "categorical" && b.type === "categorical") return "crosstab";
  return null;
}

function isPrePost(a: GeneralVariable, b: GeneralVariable) {
  return (PRE_RE.test(a.label) && POST_RE.test(b.label) && pairStem(a.label, PRE_RE) === pairStem(b.label, POST_RE))
    || (PRE_RE.test(b.label) && POST_RE.test(a.label) && pairStem(b.label, PRE_RE) === pairStem(a.label, POST_RE));
}

function samePair(left: string[], right: string[]) {
  return left.length === right.length && left.every(item => right.includes(item));
}

export function selectedComparisons(variables: GeneralVariable[], brief: GeneralBrief | undefined) {
  const byKey = new Map(variables.map(variable => [variable.key, variable]));
  const comparisons: { type: GeneralAnalysisType; variables: string[] }[] = [];
  const unsupported: string[] = [];
  for (const selection of briefComparisons(brief)) {
    const outcome = byKey.get(selection.outcomeKey);
    if (!outcome) continue;
    for (const key of selection.compareWithKeys) {
      const other = byKey.get(key);
      if (!other || other.key === outcome.key) continue;
      const kind = comparisonKind(outcome, other, isPrePost(outcome, other));
      if (!kind) {
        unsupported.push(`${outcome.label} and ${other.label}`);
        continue;
      }
      let pair = [outcome.key, other.key];
      if (kind === "compare") {
        // First variable is the numeric outcome, second is the grouping variable.
        const outcomeIsGroup = !isNumericVariable(outcome) || (outcome.type === "continuous" && outcome.grouping && isNumericVariable(other) && !(other.type === "continuous" && other.grouping));
        if (outcomeIsGroup) pair = [other.key, outcome.key];
        else if (isNumericVariable(outcome) && isCategoryVariable(other)) pair = [outcome.key, other.key];
      }
      if (kind === "paired" && POST_RE.test(outcome.label) && PRE_RE.test(other.label)) pair = [other.key, outcome.key];
      if (kind === "crosstab" && outcome.type === "multiselect") pair = [outcome.key, other.key];
      if (comparisons.some(item => item.type === kind && (samePair(item.variables, pair) || (kind === "crosstab" && samePair(item.variables, [...pair].reverse()))))) continue;
      comparisons.push({ type: kind, variables: pair });
    }
  }
  return { comparisons, unsupported };
}

export function describedVariables(variables: GeneralVariable[], brief: GeneralBrief | undefined) {
  const eligible = variables.filter(variable => DESCRIBE_TYPES.includes(variable.type));
  if (!brief?.describeKeys) return eligible;
  const selected = new Set(brief.describeKeys);
  return eligible.filter(variable => selected.has(variable.key));
}

export function descriptiveAnalyses(variables: GeneralVariable[]): GeneralPlannedAnalysis[] {
  const analyses: GeneralPlannedAnalysis[] = [];
  for (const variable of variables) {
    if (variable.type === "categorical") analyses.push({ type: "categorical", variables: [variable.key] });
    if (variable.type === "continuous") analyses.push({ type: "continuous", variables: [variable.key] });
    if (variable.type === "multiselect") analyses.push({ type: "multiselect", variables: [variable.key] });
  }
  const ratings = variables.filter(variable => variable.type === "rating");
  for (const formId of new Set(ratings.map(variable => variable.formId))) {
    const items = ratings.filter(variable => variable.formId === formId);
    analyses.push({ type: "agreement", variables: items.map(item => item.key) });
    if (items.length >= 2) analyses.push({ type: "reliability", variables: items.map(item => item.key) });
  }
  return analyses;
}

export function availability(variables: GeneralVariable[]) {
  const count = (type: GeneralVariable["type"]) => variables.filter(variable => variable.type === type).length;
  const categorical = count("categorical");
  const continuous = count("continuous");
  const rating = count("rating");
  const grouping = variables.filter(variable => variable.grouping && variable.type !== "rating").length + rating;
  const open = count("opentext");
  const status = (yes: boolean, reason: string, partial = false) => yes ? { status: "Yes", reason: "" } : partial ? { status: "Partly", reason } : { status: "No", reason };
  return {
    "Categorical counts": status(categorical > 0, "no categorical variable"),
    "Multi-select": status(count("multiselect") > 0, "no multi-select column"),
    "Continuous variable summary": status(continuous + rating > 0, "no continuous or rating variable"),
    "Agreement scales": status(rating >= 2, rating === 1 ? "1 rating column, so no reliability" : "no rating column", rating === 1),
    "Compare groups": status(continuous + rating > 0 && grouping > 0, "needs 1 continuous variable and 1 grouping variable"),
    "Crosstab (chi-square)": status(grouping >= 2, "needs 2 or more grouping variables"),
    "Paired comparison": status(continuous + rating >= 2, "needs 2 or more continuous variables"),
    Correlation: status(continuous + rating >= 2, "needs 2 or more continuous variables"),
    Themes: status(open > 0, "no open text column"),
  };
}

export function defaultPlan(variables: GeneralVariable[], brief: GeneralBrief | undefined): GeneralCalculationPlan {
  const described = describedVariables(variables, brief);
  const analyses = descriptiveAnalyses(described);
  const { comparisons, unsupported } = selectedComparisons(variables, brief);
  analyses.push(...comparisons);
  for (const pair of findPrePostPairs(variables)) {
    const already = analyses.some(item => item.type === "paired" && item.variables.includes(pair.pre.key) && item.variables.includes(pair.post.key));
    if (!already) {
      analyses.push({ type: "paired", variables: [pair.pre.key, pair.post.key] });
    }
  }
  const groups = variables.filter(variable => variable.type === "categorical");
  const describedKeys = new Set(described.map(variable => variable.key));
  for (const variable of variables.filter(item => item.type === "opentext" && describedKeys.has(item.key))) {
    analyses.push({ type: "themes", variables: [variable.key] });
    const group = groups.find(item => item.formId === variable.formId && item.distinct >= 2);
    if (group) analyses.push({ type: "themes_by_group", variables: [variable.key, group.key] });
  }
  return {
    source: "code",
    analyses,
    notes: unsupported.map(item => `The selected comparison of ${item} does not match a comparison in the template, so it was not calculated.`),
  };
}

function sameSet(a: string[], b: string[]) {
  return a.length === b.length && a.every(item => b.includes(item));
}

export function validatePlan(
  proposed: unknown,
  variables: GeneralVariable[],
  brief: GeneralBrief | undefined,
): { plan: GeneralCalculationPlan; rejected: string[] } {
  const fallback = defaultPlan(variables, brief);
  const rejected: string[] = [];
  const byKey = new Map(variables.map(variable => [variable.key, variable]));
  const raw = proposed && typeof proposed === "object" && Array.isArray((proposed as { analyses?: unknown }).analyses)
    ? (proposed as { analyses: unknown[] }).analyses
    : null;
  if (!raw) return { plan: fallback, rejected: ["The AI calculation plan was missing or unreadable."] };

  const accepted: GeneralPlannedAnalysis[] = [];
  const { comparisons } = selectedComparisons(variables, brief);
  const described = new Set(describedVariables(variables, brief).map(variable => variable.key));
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as { type?: unknown; variables?: unknown; themes?: unknown };
    const type = String(candidate.type || "") as GeneralAnalysisType;
    let keys = Array.isArray(candidate.variables) ? candidate.variables.map(String) : [];
    if (!ANALYSIS_TYPES.includes(type)) { rejected.push(`Unknown analysis "${type}".`); continue; }
    if (!keys.length || keys.some(key => !byKey.has(key))) { rejected.push(`Analysis "${type}" names a variable that is not in the data.`); continue; }
    if ((type === "agreement" || type === "reliability")) {
      keys = keys.filter(key => described.has(key));
      if (type === "reliability" && keys.length < 2) { rejected.push(`Analysis "${type}" needs at least two described rating items.`); continue; }
      if (type === "agreement" && !keys.length) { rejected.push(`Analysis "${type}" names a variable that was not chosen to describe.`); continue; }
    }
    if ((type === "categorical" || type === "continuous" || type === "multiselect" || type === "themes" || type === "themes_by_group") && !described.has(keys[0])) {
      rejected.push(`Analysis "${type}" names a variable that was not chosen to describe.`);
      continue;
    }
    const vars = keys.map(key => byKey.get(key)!);
    let valid = true;
    if (type === "categorical") valid = keys.length === 1 && vars[0].type === "categorical";
    if (type === "continuous") valid = keys.length === 1 && vars[0].type === "continuous";
    if (type === "multiselect") valid = keys.length === 1 && vars[0].type === "multiselect";
    if (type === "agreement") valid = vars.every(variable => variable.type === "rating");
    if (type === "reliability") valid = vars.length >= 2 && vars.every(variable => variable.type === "rating");
    if (type === "compare") valid = keys.length === 2 && isNumericVariable(vars[0]) && isCategoryVariable(vars[1]) && vars[0].formId === vars[1].formId;
    if (type === "crosstab") valid = keys.length === 2 && vars[0].formId === vars[1].formId && ((isCategoryVariable(vars[0]) && isCategoryVariable(vars[1])) || vars.some(variable => variable.type === "multiselect") && vars.some(isCategoryVariable));
    if (type === "paired") valid = keys.length === 2 && vars.every(isNumericVariable) && vars[0].formId === vars[1].formId && vars[0].key !== vars[1].key;
    if (type === "correlation") valid = keys.length >= 2 && vars.every(isNumericVariable) && new Set(vars.map(variable => variable.formId)).size === 1;
    if (type === "themes") valid = keys.length === 1 && vars[0].type === "opentext";
    if (type === "themes_by_group") valid = keys.length === 2 && vars[0].type === "opentext" && isCategoryVariable(vars[1]) && vars[0].formId === vars[1].formId;
    if (!valid) { rejected.push(`Analysis "${type}" does not match the types of ${vars.map(variable => variable.label).join(", ")}.`); continue; }

    const comparisonTypes: GeneralAnalysisType[] = ["compare", "crosstab", "paired", "correlation"];
    if (comparisonTypes.includes(type)) {
      const matchesSelection = comparisons.some(comparison => {
        if (comparison.type !== type && !(type === "correlation" && comparison.type === "correlation")) return false;
        if (type === "correlation") return comparison.variables.every(key => keys.includes(key));
        return sameSet(comparison.variables, keys) || (type === "crosstab" && sameSet(comparison.variables, [...keys].reverse()));
      });
      const detectedPair = type === "paired" && findPrePostPairs(variables).some(pair => keys.includes(pair.pre.key) && keys.includes(pair.post.key));
      if (!matchesSelection && !detectedPair) {
        rejected.push(`Comparison "${type}" for ${vars.map(variable => variable.label).join(" and ")} was not among the variables chosen for comparison.`);
        continue;
      }
    }
    if (accepted.some(existing => existing.type === type && sameSet(existing.variables, keys))) continue;
    const themes = Array.isArray(candidate.themes)
      ? candidate.themes.flatMap(theme => {
        if (!theme || typeof theme !== "object") return [];
        const entry = theme as { name?: unknown; keywords?: unknown };
        const name = String(entry.name || "").trim();
        const keywords = Array.isArray(entry.keywords) ? entry.keywords.map(keyword => String(keyword).trim()).filter(Boolean) : [];
        return name && keywords.length ? [{ name: name.slice(0, 80), keywords: keywords.slice(0, 30) }] : [];
      })
      : undefined;
    accepted.push({ type, variables: keys, ...(themes?.length && (type === "themes" || type === "themes_by_group") ? { themes } : {}) });
  }

  // Required descriptive analyses remain for the variables chosen to describe.
  for (const required of descriptiveAnalyses(describedVariables(variables, brief))) {
    const present = accepted.some(item => item.type === required.type && (required.type === "agreement" || required.type === "reliability"
      ? required.variables.every(key => item.variables.includes(key))
      : sameSet(item.variables, required.variables)));
    if (!present) {
      if (required.type === "agreement" || required.type === "reliability") {
        for (let index = accepted.length - 1; index >= 0; index -= 1) {
          if (accepted[index].type === required.type && accepted[index].variables.some(key => required.variables.includes(key))) accepted.splice(index, 1);
        }
      }
      accepted.push(required);
    }
  }
  // Every selected comparison that the types support must be calculated.
  for (const comparison of comparisons) {
    const present = accepted.some(item => item.type === comparison.type && (
      comparison.type === "correlation"
        ? comparison.variables.every(key => item.variables.includes(key))
        : sameSet(item.variables, comparison.variables) || (comparison.type === "crosstab" && sameSet(item.variables, [...comparison.variables].reverse()))
    ));
    if (!present) accepted.push(comparison);
  }
  for (const required of fallback.analyses.filter(item => item.type === "paired" || item.type === "themes" || item.type === "themes_by_group")) {
    if (required.type === "paired" && !accepted.some(item => item.type === "paired" && sameSet(item.variables, required.variables))) accepted.push(required);
    if (required.type === "themes" && described.has(required.variables[0]) && !accepted.some(item => item.type === "themes" && sameSet(item.variables, required.variables))) accepted.push(required);
    if (required.type === "themes_by_group" && described.has(required.variables[0]) && !accepted.some(item => item.type === "themes_by_group" && item.variables[0] === required.variables[0])) accepted.push(required);
  }

  // Correlation analyses selected separately are combined into one matrix per form when they overlap.
  const correlations = accepted.filter(item => item.type === "correlation");
  const others = accepted.filter(item => item.type !== "correlation");
  const merged: GeneralPlannedAnalysis[] = [];
  for (const correlation of correlations) {
    const formId = byKey.get(correlation.variables[0])!.formId;
    const existing = merged.find(item => byKey.get(item.variables[0])!.formId === formId);
    if (existing) existing.variables = [...new Set([...existing.variables, ...correlation.variables])];
    else merged.push({ type: "correlation", variables: [...new Set(correlation.variables)] });
  }

  if (!accepted.length) return { plan: fallback, rejected: [...rejected, "The AI calculation plan contained no usable analysis."] };
  return {
    plan: { source: "ai", analyses: [...others, ...merged], notes: fallback.notes },
    rejected,
  };
}

export function comparisonChoices(variables: GeneralVariable[]) {
  return variables.filter(comparable);
}
