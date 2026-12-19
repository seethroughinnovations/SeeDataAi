import { z } from "zod";
import { fail } from "@/server/errors";
import { json, readBody } from "@/server/http/response";
import * as repo from "@/server/repositories";
import { formInput, validateAnswers } from "@/server/validation";
import { generateForm, generateReport, generateSamples, nextInferentialBriefTurn, refineForm } from "@/server/ai";
import { briefIsComplete, inferentialFieldChoices, matchInferentialKeys } from "@/lib/inferential/brief";
import type { Answer, Form, InferentialBrief } from "@/lib/types";
import { analysisUnits } from "./analytics";

export async function handleAi(request: Request, id?: string, action?: string) {
  if (id === "refine") {
    const input = z.object({ form: formInput, prompt: z.string().trim().min(1).max(10000) }).parse(await readBody(request));
    const result = await refineForm(input.form, input.prompt);
    return json({ ...result, form: { ...result.form, surveyId: input.form.surveyId, version: input.form.version } });
  }
  if (id === "form") {
    const input = z.object({ prompt: z.string().max(10000), image: z.string().optional() }).parse(await readBody(request));
    if (!input.prompt.trim() && !input.image) fail(400, "Enter a prompt or upload an image.");
    return json(await generateForm(input.prompt, input.image));
  }
  if (id === "samples" && action) {
    const form = repo.getForm(action);
    const samples = await generateSamples(form.fields);
    const sampleImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const answers = samples.map(s => {
      const withImages = { ...s };
      for (const field of form.fields) if (field.type === "image") withImages[field.id] = sampleImage; else if (field.type === "images") withImages[field.id] = [sampleImage];
      return validateAnswers(form, withImages);
    });
    repo.transaction(() => answers.forEach(a => repo.insertResponse(form, a)));
    return json({ count: answers.length });
  }
  if (id === "inferential-brief") {
    const input = z.object({
      surveyId: z.string(),
      formId: z.string().nullable(),
      sourceId: z.string().nullable().optional(),
      collected: z.object({
        objective: z.string().max(2000).optional(),
        outcomeKeys: z.array(z.string().max(200)).max(8).optional(),
        compareWithKeys: z.array(z.string().max(200)).max(8).optional(),
      }).optional(),
      answer: z.string().max(2000).optional(),
      suggestion: z.object({
        id: z.string().max(200),
        label: z.string().max(300),
        detail: z.string().max(500).optional().default(""),
        objective: z.string().max(2000).optional(),
        outcomeKeys: z.array(z.string().max(200)).max(8).optional(),
        compareWithKeys: z.array(z.string().max(200)).max(8).optional(),
      }).optional(),
    }).parse(await readBody(request));
    const workspace = repo.workspace();
    if (!workspace.surveys.some(s => s.id === input.surveyId)) fail(404, "Survey not found.");
    const { units } = analysisUnits(workspace, input.surveyId, input.formId, input.sourceId);
    if (!units.length) fail(404, "No matching forms or data sources.");
    const survey = workspace.surveys.find(s => s.id === input.surveyId)!;
    return json(await nextInferentialBriefTurn({
      surveyName: survey.name,
      surveyDescription: survey.description,
      forms: units.map(item => item.form),
      collected: input.collected,
      answer: input.answer,
      suggestion: input.suggestion,
    }));
  }
  if (id === "report") {
    const inferentialBrief = z.object({
      objective: z.string().trim().min(1).max(2000),
      outcomeKeys: z.array(z.string().max(200)).min(1).max(8),
      compareWithKeys: z.array(z.string().max(200)).min(1).max(8),
    });
    const input = z.object({
      surveyId: z.string(),
      formId: z.string().nullable(),
      sourceId: z.string().nullable().optional(),
      reportType: z.enum(["descriptive", "inferential", "qualitative", "quantitative"]).default("descriptive"),
      inferentialBrief: inferentialBrief.optional(),
    }).parse(await readBody(request));
    const workspace = repo.workspace();
    if (!workspace.surveys.some(s => s.id === input.surveyId)) fail(404, "Survey not found.");
    const { units: formPages } = analysisUnits(workspace, input.surveyId, input.formId, input.sourceId);
    if (!formPages.length) fail(404, "No matching forms or data sources.");
    const survey = workspace.surveys.find(s => s.id === input.surveyId)!;
    const forms = formPages.map(item => item.form);
    const redact = (form: Form, answers: Record<string, Answer>) => Object.fromEntries(Object.entries(answers).map(([key, value]) =>
      [key, ["image", "images"].includes(form.fields.find(field => field.id === key)?.type || "") ? "[image omitted]" : typeof value === "string" ? value.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[redacted]").slice(0, 2000) : value]));
    const count = formPages.reduce((sum, item) => sum + item.page.total, 0);
    if (!count) fail(400, "Collect responses or import data before generating a report.");
    let brief: InferentialBrief | undefined;
    if (input.reportType === "inferential") {
      if (!briefIsComplete(input.inferentialBrief)) fail(400, "Answer the objective and comparison questions before generating an inferential report.");
      const catalog = inferentialFieldChoices(forms);
      const outcomeKeys = matchInferentialKeys(catalog.all, input.inferentialBrief.outcomeKeys);
      const compareWithKeys = matchInferentialKeys(catalog.all, input.inferentialBrief.compareWithKeys).filter(key => !outcomeKeys.includes(key));
      if (!outcomeKeys.length || !compareWithKeys.length) fail(400, "Choose at least one outcome and one variable to compare it with.");
      brief = { objective: input.inferentialBrief.objective.trim(), outcomeKeys, compareWithKeys };
    }
    const dataset = input.reportType === "inferential"
      ? {
          surveyName: survey.name,
          surveyDescription: survey.description,
          formId: input.formId,
          forms: formPages.map(({ form, page }) => ({
            id: form.id,
            title: form.title,
            fields: form.fields,
            total: page.total,
            samples: page.rows.map(r => ({ submittedAt: r.submittedAt, answers: redact(form, r.answers) })),
          })),
          brief,
        }
      : formPages.map(({ form, page }) => ({
          title: form.title,
          fields: form.fields,
          total: page.total,
          samples: page.rows.map(r => redact(form, r.answers)),
        }));
    const data = await generateReport(dataset, input.reportType);
    const prefix = input.sourceId ? `source_${input.sourceId}` : input.formId ? `form_${input.formId}` : `survey_${input.surveyId}`;
    const report = {
      id: `${prefix}_${input.reportType}`,
      ...input,
      generatedAt: new Date().toISOString(),
      responseCount: count,
      data,
    };
    repo.saveReport(report);
    return json(report);
  }
}
