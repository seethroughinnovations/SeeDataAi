import { z } from "zod";
import { fieldTypes, type ReportType } from "@/lib/types";

export const reportSchema = z.object({
  reportTitle: z.string(), subtitle: z.string(), executiveSummary: z.string(),
  kpis: z.array(z.object({ label: z.string(), value: z.string(), delta: z.string(), sentiment: z.string(), context: z.string() })),
  charts: z.array(z.object({ title: z.string(), subtitle: z.string(), type: z.string(), metricLabel: z.string(), labels: z.array(z.string()), values: z.array(z.number()), insight: z.string() })),
  tables: z.array(z.object({ title: z.string(), description: z.string(), headers: z.array(z.string()), rows: z.array(z.array(z.string())) })),
  keyFindings: z.array(z.object({ title: z.string(), sentiment: z.string(), detail: z.string(), evidence: z.string() })),
  recommendations: z.array(z.object({ title: z.string(), priority: z.string(), owner: z.string(), action: z.string(), expectedImpact: z.string() })),
});

// The provider schema constrains the shape while local validation checks references and rules.
export const formResponseSchema = {
  type: "object", properties: {
    title: { type: "string" }, description: { type: "string" },
    fields: { type: "array", items: { type: "object", properties: {
      id: { type: "string" }, label: { type: "string" }, type: { type: "string", enum: fieldTypes },
      required: { type: "boolean" }, placeholder: { type: "string" }, helpText: { type: "string" },
      step: { type: "integer", minimum: 1, maximum: 50 }, hidden: { type: "boolean" },
      defaultMode: { type: "string", enum: ["fixed", "open_date"] },
      defaultValue: { anyOf: [{ type: "string" }, { type: "number" }, { type: "array", items: { type: "string" } }] },
      options: { type: "array", items: { type: "string" } },
      stepVisibility: { type: "object", properties: {
        match: { type: "string", enum: ["all", "any"] },
        conditions: { type: "array", items: { type: "object", properties: {
          fieldId: { type: "string" }, operator: { type: "string", enum: ["equals", "not_equals", "contains", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal", "is_empty", "is_answered"] },
          value: { type: "string" },
        }, required: ["fieldId", "operator"] } },
      }, required: ["match", "conditions"] },
      visibility: { type: "object", properties: {
        match: { type: "string", enum: ["all", "any"] },
        conditions: { type: "array", items: { type: "object", properties: {
          fieldId: { type: "string" }, operator: { type: "string", enum: ["equals", "not_equals", "contains", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal", "is_empty", "is_answered"] },
          value: { type: "string" },
        }, required: ["fieldId", "operator"] } },
      }, required: ["match", "conditions"] },
    }, required: ["id", "label", "type", "required"] } },
  }, required: ["title", "description", "fields"],
};

export const reportInstructions: Record<ReportType, string> = {
  general: "Produce a general survey report following the general survey report template.",
  descriptive: "Produce descriptive statistical analysis: summarize valid response counts, missing data, frequencies and percentages; for suitable numeric variables include center and spread where supported. Explain denominators and avoid causal or population-level claims.",
  inferential: "Produce inferential statistical analysis only where the data and study design support it. State the hypothesis, test, assumptions, sample sizes, effect sizes and uncertainty where calculable. Do not invent p-values, confidence intervals, significance, random sampling, independence or causal effects. If a valid test cannot be established or reliably calculated, explain why and describe the evidence as exploratory instead.",
  qualitative: "Produce a qualitative report focused on open-ended answers: identify recurring themes, contrasting views and illustrative excerpts grounded in the responses. Explain how themes were derived and their limitations. Do not invent quotations or overstate theme prevalence; if there is insufficient text, say so.",
  quantitative: "Produce a quantitative report focused on measurable responses: summarize relevant distributions, numerical comparisons and patterns with counts, denominators and appropriate charts. Distinguish observed patterns from inference or causation, and identify missing or insufficient numeric data.",
};

export const inferentialNarrativeSchema = z.object({
  question: z.string(),
  plainWords: z.string(),
  background: z.string(),
  hypotheses: z.array(z.object({ id: z.string(), question: z.string(), h0: z.string(), h1: z.string() })),
  readings: z.array(z.object({ id: z.string(), text: z.string() })),
  interpretation: z.string(),
  statisticalVsPractical: z.string(),
  possibleExplanations: z.string(),
  conclusions: z.array(z.string()),
  recommendations: z.array(z.object({ recommendation: z.string(), basedOn: z.string(), forWhom: z.string(), priority: z.string(), when: z.string() })),
  limitations: z.array(z.string()),
  chartInsights: z.array(z.object({ title: z.string(), insight: z.string() })),
  mainRecommendations: z.array(z.string()),
});

export const briefTurnSchema = z.object({
  message: z.string(),
  suggestions: z.array(z.object({
    label: z.string(),
    detail: z.string().optional(),
    objective: z.string().optional(),
    outcomeLabels: z.array(z.string()).optional(),
    compareWithLabels: z.array(z.string()).optional(),
  })).max(6),
});
