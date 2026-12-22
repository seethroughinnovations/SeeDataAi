import { z } from "zod";
import { fail } from "@/server/errors";
import { json, readBody } from "@/server/http/response";
import * as repo from "@/server/repositories";
import { formInput, validateAnswers } from "@/server/validation";
import { generateForm, generateReport, generateSamples, nextInferentialBriefTurn, refineForm } from "@/server/ai";
import { briefIsComplete, inferentialFieldChoices, matchInferentialKeys } from "@/lib/inferential/brief";
import { generateGeneralReport } from "@/server/ai/general-report";
import { buildVariables, collectRows, comparable } from "@/server/analytics/general/dataset";
import type { GeneralFieldChoice } from "@/lib/types";

function generalFieldChoices(forms: { id: string; title: string; fields: Form["fields"]; samples: { submittedAt: string; answers: Record<string, Answer> }[] }[], imported: Set<string>): GeneralFieldChoice[] {
  const dataset = { surveyName: "", surveyDescription: "", forms };
  const variables = buildVariables(dataset, collectRows(dataset), imported);
  return variables.filter(comparable).map(variable => ({
    key: variable.key,
    label: variable.label,
    type: variable.fieldType,
    variableType: variable.type,
    kind: variable.type === "continuous" || variable.type === "rating" ? "numeric" : "category",
  }));
}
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
    const form = await repo.getForm(action);
    const samples = await generateSamples(form.fields);
    const sampleImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const answers = samples.map(s => {
      const withImages = { ...s };
      for (const field of form.fields) if (field.type === "image") withImages[field.id] = sampleImage; else if (field.type === "images") withImages[field.id] = [sampleImage];
      return validateAnswers(form, withImages);
    });
    await repo.importResponses(form, answers.map(a => ({ answers: a })));
    return json({ count: answers.length });
  }
  if (id === "general-fields") {
    const input = z.object({
      surveyId: z.string(),
      formId: z.string().nullable(),
      sourceId: z.string().nullable().optional(),
    }).parse(await readBody(request));
    const workspace = await repo.workspace();
    if (!workspace.surveys.some(s => s.id === input.surveyId)) fail(404, "Survey not found.");
    const { units } = await analysisUnits(workspace, input.surveyId, input.formId, input.sourceId);
    if (!units.length) fail(404, "No matching forms or data sources.");
    const sourceIds = new Set(workspace.dataSources.map(source => source.id));
    const forms = await Promise.all(units.map(async ({ form }) => {
      const imported = sourceIds.has(form.id);
      const samples: { submittedAt: string; answers: Record<string, Answer> }[] = [];
      for (let offset = 0; ; offset += 500) {
        const page = imported ? await repo.dataRows(form.id, 500, offset) : await repo.responses(form.id, 500, offset);
        for (const row of page.rows) samples.push({ submittedAt: row.submittedAt, answers: row.answers });
        if (!page.rows.length || offset + page.rows.length >= page.total) break;
      }
      return { id: form.id, title: form.title, fields: form.fields, samples, imported };
    }));
    return json({ fields: generalFieldChoices(forms, new Set(forms.filter(form => form.imported).map(form => form.id))) });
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
    const workspace = await repo.workspace();
    if (!workspace.surveys.some(s => s.id === input.surveyId)) fail(404, "Survey not found.");
    const { units } = await analysisUnits(workspace, input.surveyId, input.formId, input.sourceId);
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
      reportType: z.enum(["descriptive", "general", "inferential", "qualitative", "quantitative"]).default("descriptive"),
      inferentialBrief: inferentialBrief.optional(),
      generalBrief: z.object({
        outcomeKeys: z.array(z.string().max(300)),
        compareWithKeys: z.array(z.string().max(300)),
      }).optional(),
    }).parse(await readBody(request));
    const workspace = await repo.workspace();
    if (!workspace.surveys.some(s => s.id === input.surveyId)) fail(404, "Survey not found.");
    const { units: formPages } = await analysisUnits(workspace, input.surveyId, input.formId, input.sourceId);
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
    if (input.reportType === "general") {
      const sourceIds = new Set(workspace.dataSources.map(source => source.id));
      const units = await Promise.all(formPages.map(async ({ form }) => {
        const imported = sourceIds.has(form.id);
        const samples: { id: string; submittedAt: string; answers: Record<string, Answer> }[] = [];
        const batch = 500;
        for (let offset = 0; ; offset += batch) {
          const page = imported ? await repo.dataRows(form.id, batch, offset) : await repo.responses(form.id, batch, offset);
          for (const row of page.rows) samples.push({ id: row.id, submittedAt: row.submittedAt, answers: redact(form, row.answers) });
          if (!page.rows.length || offset + page.rows.length >= page.total) break;
        }
        return { id: form.id, title: form.title, fields: form.fields, samples, imported };
      }));
      const choices = generalFieldChoices(units, new Set(units.filter(unit => unit.imported).map(unit => unit.id)));
      const comparableCount = choices.length;
      const outcomeKeys = matchInferentialKeys(choices, input.generalBrief?.outcomeKeys).slice(0, 1);
      const compareWithKeys = matchInferentialKeys(choices, input.generalBrief?.compareWithKeys).filter(key => !outcomeKeys.includes(key));
      if (comparableCount >= 2 && (!outcomeKeys.length || !compareWithKeys.length)) fail(400, "Choose an outcome and at least one variable to compare it with.");
      const generalBrief = { outcomeKeys, compareWithKeys };
      const data = await generateGeneralReport({
        surveyName: survey.name,
        surveyDescription: survey.description,
        forms: units.map(({ id, title, fields, samples }) => ({ id, title, fields, samples })),
        brief: generalBrief,
        importedForms: units.filter(unit => unit.imported).map(unit => unit.id),
      } as Parameters<typeof generateGeneralReport>[0]);
      const prefix = input.sourceId ? `source_${input.sourceId}` : input.formId ? `form_${input.formId}` : `survey_${input.surveyId}`;
      const total = units.reduce((sum, unit) => sum + unit.samples.length, 0);
      const report = {
        id: `${prefix}_general`,
        ...input,
        generatedAt: new Date().toISOString(),
        responseCount: total || count,
        data,
      };
      await repo.saveReport(report);
      return json(report);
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
    await repo.saveReport(report);
    return json(report);
  }
}
