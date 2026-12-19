import { z } from "zod";
import { authenticated, login, logout } from "../../../server/auth";
import { db } from "../../../server/db";
import { HttpError, fail } from "../../../server/errors";
import * as repo from "../../../server/repository";
import { formInput, surveyInput, validateAnswers } from "../../../server/validation";
import { generateForm, generateReport, generateSamples, nextInferentialBriefTurn, refineForm } from "../../../server/gemini";
import { briefIsComplete, inferentialFieldChoices, matchInferentialKeys } from "../../../lib/inferential-brief";
import type { Answer, DataSource, Form, InferentialBrief } from "../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const documentBlock = z.object({
  id: z.string().min(1).max(100), type: z.enum(["text", "table", "chart", "stat"]), title: z.string().max(10000), text: z.string().max(100000),
  style: z.enum(["paragraph", "heading", "bullet"]).optional(),
  stat: z.object({ value: z.string().max(10000), context: z.string().max(10000), delta: z.string().max(10000), sentiment: z.string().max(10000) }).optional(),
  headers: z.array(z.string().max(10000)).max(100).optional(), rows: z.array(z.array(z.string().max(10000)).max(100)).max(1000).optional(),
  chart: z.object({ type: z.string().max(100), labels: z.array(z.string().max(10000)).max(1000), values: z.array(z.number()).max(1000), metricLabel: z.string().max(10000), series: z.array(z.object({ name: z.string().max(10000), values: z.array(z.number()).max(1000), errors: z.array(z.number()).max(1000).optional() })).max(20).optional(), errors: z.array(z.number()).max(1000).optional() }).optional(),
}).superRefine((block, ctx) => {
  if (block.type === "table" && (!block.headers || !block.rows)) ctx.addIssue({ code: "custom", message: "Table data is required." });
  if (block.type === "stat" && !block.stat) ctx.addIssue({ code: "custom", message: "Statistic data is required." });
  if (block.type === "chart" && !block.chart) ctx.addIssue({ code: "custom", message: "Chart data is required." });
});
const attempts = new Map<string, { count: number; until: number }>();
const eventAttempts = new Map<string, { count: number; until: number }>();
function json(data: unknown, status = 200, headers?: HeadersInit) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
function clientKey(request: Request) {
  return process.env.TRUST_PROXY === "true" ? (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim() : "local";
}
function limitLogin(request: Request) {
  const key = clientKey(request);
  const entry = attempts.get(key);
  if (!entry || entry.until < Date.now()) {
    attempts.set(key, { count: 1, until: Date.now() + 60000 });
    return;
  }
  if (++entry.count > 10) fail(429, "Too many sign-in attempts. Try again in a minute.");
}
function limitEvents(request: Request) {
  const key = clientKey(request);
  const entry = eventAttempts.get(key);
  if (!entry || entry.until < Date.now()) {
    eventAttempts.set(key, { count: 1, until: Date.now() + 60000 });
    return;
  }
  if (++entry.count > 120) fail(429, "Too many tracking events. Try again shortly.");
}
function csvEscape(value: unknown) {
  let text = String(value ?? "");
  if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
function analysisUnits(workspace: ReturnType<typeof repo.workspace>, surveyId: string, formId: string | null, sourceId?: string | null) {
  if (sourceId) {
    const source = workspace.dataSources.find(item => item.surveyId === surveyId && item.id === sourceId);
    if (!source) return { forms: [] as Form[], units: [] as { form: Form; page: ReturnType<typeof repo.dataRows> }[] };
    const form = repo.dataSourceAsForm(source);
    return { forms: [form], units: [{ form, page: repo.dataRows(source.id, 60, 0) }] };
  }
  const forms = workspace.forms.filter(f => f.surveyId === surveyId && (!formId || f.id === formId));
  const sources = formId ? [] : workspace.dataSources.filter(source => source.surveyId === surveyId);
  return {
    forms,
    units: [
      ...forms.map(form => ({ form, page: repo.responses(form.id, 60, 0) })),
      ...sources.map(source => ({ form: repo.dataSourceAsForm(source), page: repo.dataRows(source.id, 60, 0) })),
    ],
  };
}
async function handle(request: Request, context: { params: Promise<{ path: string[] }> }) {
  try {
    const { path } = await context.params;
    const [resource, id, action] = path;
    const method = request.method;
    if (method !== "GET") {
      const origin = request.headers.get("origin");
      if (origin && new URL(origin).host !== new URL(request.url).host) fail(403, "Invalid request origin.");
    }
    const body = async () => {
      const length = Number(request.headers.get("content-length") || 0);
      if (length > 8000000) fail(413, "Request is too large.");
      try { return await request.json(); } catch { return fail(400, "Invalid JSON."); }
    };
    if (resource === "health" && method === "GET") {
      db().prepare("SELECT 1").get();
      return json({ status: "ok" });
    }
    if (resource === "session") {
      if (method === "GET") return json({ authenticated: authenticated(request) });
      if (method === "POST") {
        limitLogin(request);
        const input = z.object({ password: z.string().max(1000) }).parse(await body());
        const cookie = login(input.password, request);
        if (!cookie) fail(401, "Invalid password or admin sign-in is not configured.");
        return json({ ok: true }, 200, { "Set-Cookie": cookie });
      }
      if (method === "DELETE") return json({ ok: true }, 200, { "Set-Cookie": logout(request) });
    }
    if (resource === "public" && id) {
      const form = repo.getForm(id);
      if (action === "event" && method === "POST") {
        limitEvents(request);
        const input = z.object({
          type: z.enum(["view", "start"]),
          visitorKey: z.string().max(100).optional(),
          referrer: z.string().max(500).optional(),
          utmSource: z.string().max(100).optional(),
          utmMedium: z.string().max(100).optional(),
          utmCampaign: z.string().max(100).optional(),
        }).parse(await body());
        return json(repo.insertLinkEvent(form, {
          ...input,
          userAgent: request.headers.get("user-agent") || "",
        }), 201);
      }
      if (method === "GET") return json(form);
      if (method === "POST") {
        const input = z.object({
          answers: z.unknown(),
          version: z.number(),
          visitorKey: z.string().max(100).optional(),
          referrer: z.string().max(500).optional(),
          utmSource: z.string().max(100).optional(),
          utmMedium: z.string().max(100).optional(),
          utmCampaign: z.string().max(100).optional(),
        }).parse(await body());
        if (input.version !== form.version) fail(409, "This form changed. Reload it before submitting.");
        return json(repo.insertResponse(form, validateAnswers(form, input.answers), undefined, {
          visitorKey: input.visitorKey,
          referrer: input.referrer,
          utmSource: input.utmSource,
          utmMedium: input.utmMedium,
          utmCampaign: input.utmCampaign,
          userAgent: request.headers.get("user-agent") || "",
        }), 201);
      }
    }
    if (!authenticated(request)) fail(401, "Sign in to access the workspace.");
    if (resource === "workspace" && method === "GET") return json(repo.workspace());
    if (resource === "analytics" && id && method === "GET") {
      const url = new URL(request.url);
      if (action === "activity") {
        const limit = Math.min(100, Math.max(1, Math.floor(Number(url.searchParams.get("limit")) || 25)));
        const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset")) || 0));
        return json(repo.linkActivity(id, {
          limit,
          offset,
          search: (url.searchParams.get("search") || "").slice(0, 200),
          from: url.searchParams.get("from") || null,
          to: url.searchParams.get("to") || null,
          formId: url.searchParams.get("formId") || null,
          type: url.searchParams.get("type") || null,
        }));
      }
      const rangeRaw = url.searchParams.get("range");
      const rangeDays = rangeRaw === "all" ? null : Math.min(90, Math.max(1, Math.floor(Number(rangeRaw) || 30)));
      const formId = url.searchParams.get("formId");
      return json(repo.linkTracking(id, rangeDays, formId || null));
    }
    if (resource === "documents") {
      if (!id && method === "GET") return json(repo.listDocuments());
      if (!id && method === "POST") {
        const input = z.object({ title: z.string().trim().min(1).max(200) }).parse(await body());
        return json(repo.createDocument(input.title), 201);
      }
      if (id && !action && method === "GET") return json(repo.getDocument(id));
      if (id && !action && method === "PUT") {
        const input = z.object({ title: z.string().trim().min(1).max(200), blocks: z.array(documentBlock).max(1000), version: z.number().int().positive() }).parse(await body());
        return json(repo.updateDocument(id, input.title, input.blocks, input.version));
      }
      if (id && action === "blocks" && method === "POST") {
        const input = z.object({ block: documentBlock, version: z.number().int().positive() }).parse(await body());
        return json(repo.appendDocumentBlock(id, input.block, input.version));
      }
    }
    if (resource === "surveys") {
      if (id && action === "import" && method === "POST") {
        const input = z.object({
          csv: z.string().min(1).max(2 * 1024 * 1024),
          title: z.string().trim().max(200).optional(),
          mode: z.enum(["form", "data"]).default("form"),
        }).parse(await body());
        const { parseCsv, parseSurveyCsv, parseDataSourceCsv } = await import("../../../lib/csv");
        const rowsRaw = parseCsv(input.csv.replace(/^\uFEFF/, ""));
        if (!rowsRaw.length) fail(400, "CSV is empty.");
        if (rowsRaw.length - 1 > 500) fail(400, "CSV can include at most 500 data rows.");
        if (input.mode === "data") {
          if (!db().prepare("SELECT 1 FROM surveys WHERE id = ?").get(id)) fail(404, "Survey not found.");
          let parsed;
          try {
            parsed = parseDataSourceCsv(rowsRaw, input.title || "Imported data");
          } catch (error) {
            fail(400, error instanceof Error ? error.message : "Invalid CSV.");
          }
          const sourceDraft = { id: "pending", surveyId: id, title: parsed.title, description: "Imported from CSV.", fields: parsed.fields, createdAt: "" } as DataSource;
          const softForm = { ...repo.dataSourceAsForm(sourceDraft), fields: sourceDraft.fields.map(field => ({ ...field, required: false, hidden: field.type === "image" || field.type === "images" ? true : field.hidden })) };
          const rows = parsed.rows.map((row, index) => {
            try {
              return { answers: validateAnswers(softForm, row.answers), submittedAt: row.submittedAt };
            } catch (error) {
              fail(400, `Row ${index + 1}: ${error instanceof HttpError ? error.message : "invalid answers."}`);
            }
          });
          return json(repo.transaction(() => {
            const saved = repo.saveDataSource({ surveyId: id, title: parsed.title, description: "Imported from CSV.", fields: parsed.fields });
            const created = repo.getDataSource(saved.id);
            for (const row of rows) repo.insertDataRow(created, row.answers, row.submittedAt);
            return { id: created.id, rowCount: rows.length, kind: "data" as const };
          }), 201);
        }
        let parsed;
        try {
          parsed = parseSurveyCsv(rowsRaw, input.title || "Imported form");
        } catch (error) {
          fail(400, error instanceof Error ? error.message : "Invalid CSV.");
        }
        const form = formInput.parse({
          surveyId: id,
          title: parsed.title,
          description: parsed.rows.length ? "Imported from CSV." : "Form created from CSV import.",
          fields: parsed.fields,
        }) as Form;
        const draft = { ...form, id: "pending", createdAt: "", version: 1 };
        const softForm = { ...draft, fields: draft.fields.map(field => ({ ...field, required: false, hidden: field.type === "image" || field.type === "images" ? true : field.hidden })) };
        const rows = parsed.rows.map((row, index) => {
          try {
            return { answers: validateAnswers(softForm, row.answers), submittedAt: row.submittedAt };
          } catch (error) {
            fail(400, `Row ${index + 1}: ${error instanceof HttpError ? error.message : "invalid answers."}`);
          }
        });
        return json(repo.transaction(() => {
          const saved = repo.saveForm(form);
          const created = repo.getForm(saved.id);
          for (const row of rows) repo.insertResponse(created, row.answers, row.submittedAt);
          return { id: created.id, responseCount: rows.length, kind: "form" as const };
        }), 201);
      }
      if ((method === "POST" || method === "PUT") && action !== "import") {
        const input = surveyInput.parse(await body());
        return json(repo.saveSurvey(input.name, input.description, method === "PUT" ? id : undefined));
      }
      if (method === "DELETE" && id) { repo.deleteEntity("surveys", id); return json({ ok: true }); }
    }
    if (resource === "forms") {
      if (method === "POST" || method === "PUT") {
        const input = formInput.parse(await body());
        if (method === "PUT" && (!id || !input.version)) fail(400, "Form version is required.");
        return json(repo.saveForm(input as Form, method === "PUT" ? id : undefined));
      }
      if (method === "DELETE" && id) { repo.deleteEntity("forms", id); return json({ ok: true }); }
    }
    if (resource === "data-sources" && id) {
      const source = repo.getDataSource(id);
      if (method === "DELETE" && !action) {
        repo.deleteDataSource(id);
        return json({ ok: true });
      }
      if (action === "import" && method === "POST") {
        const input = z.object({
          csv: z.string().min(1).max(2 * 1024 * 1024),
        }).parse(await body());
        const { parseCsv, validateResponseCsv, responseRowsFromCsv } = await import("../../../lib/csv");
        const rowsRaw = parseCsv(input.csv.replace(/^\uFEFF/, ""));
        if (!rowsRaw.length) fail(400, "CSV is empty.");
        if (rowsRaw.length - 1 > 500) fail(400, "CSV can include at most 500 data rows.");
        const form = repo.dataSourceAsForm(source);
        const check = validateResponseCsv(form, rowsRaw);
        if (!check.ok) fail(400, check.summary);
        let parsed;
        try {
          parsed = responseRowsFromCsv(form, rowsRaw);
        } catch (error) {
          fail(400, error instanceof Error ? error.message : "Invalid CSV rows.");
        }
        if (!parsed.length) fail(400, "CSV has no data rows.");
        const softForm = { ...form, fields: form.fields.map(field => ({ ...field, required: false, hidden: field.type === "image" || field.type === "images" ? true : field.hidden })) };
        const rows = parsed.map((row, index) => {
          try {
            return { answers: validateAnswers(softForm, row.answers), submittedAt: row.submittedAt };
          } catch (error) {
            fail(400, `Row ${index + 1}: ${error instanceof HttpError ? error.message : "invalid answers."}`);
          }
        });
        return json(repo.importDataRows(source, rows), 201);
      }
      if (method === "GET" && action === "csv") {
        const fields = source.fields;
        const encoder = new TextEncoder();
        let offset = 0;
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(["Row ID", "Imported At", ...fields.map(f => f.label)].map(csvEscape).join(",") + "\n"));
          },
          pull(controller) {
            const page = repo.dataRows(id, 500, offset);
            for (const row of page.rows) {
              const values = fields.map(f => Array.isArray(row.answers[f.id]) ? (row.answers[f.id] as string[]).join("; ") : row.answers[f.id]);
              controller.enqueue(encoder.encode([row.id, row.submittedAt, ...values].map(csvEscape).join(",") + "\n"));
            }
            offset += page.rows.length;
            if (offset >= page.total || !page.rows.length) controller.close();
          },
        });
        return new Response(stream, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="data.csv"', "Cache-Control": "no-store" } });
      }
      if (method === "GET" && (!action || action === "rows")) {
        const url = new URL(request.url);
        const limit = Math.min(200, Math.max(1, Math.floor(Number(url.searchParams.get("limit")) || 50)));
        const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset")) || 0));
        return json(repo.searchDataRows(id, limit, offset, (url.searchParams.get("search") || "").slice(0, 500),
          url.searchParams.get("sort") || "submittedAt", url.searchParams.get("direction") || "desc"));
      }
    }
    if (resource === "responses" && id && action === "import" && method === "POST") {
      const form = repo.getForm(id);
      const input = z.object({
        csv: z.string().min(1).max(2 * 1024 * 1024),
      }).parse(await body());
      const { parseCsv, validateResponseCsv, responseRowsFromCsv } = await import("../../../lib/csv");
      const rowsRaw = parseCsv(input.csv.replace(/^\uFEFF/, ""));
      if (!rowsRaw.length) fail(400, "CSV is empty.");
      if (rowsRaw.length - 1 > 500) fail(400, "CSV can include at most 500 data rows.");
      const check = validateResponseCsv(form, rowsRaw);
      if (!check.ok) fail(400, check.summary);
      let parsed;
      try {
        parsed = responseRowsFromCsv(form, rowsRaw);
      } catch (error) {
        fail(400, error instanceof Error ? error.message : "Invalid CSV rows.");
      }
      if (!parsed.length) fail(400, "CSV has no data rows.");
      const softForm = { ...form, fields: form.fields.map(field => ({ ...field, required: false, hidden: field.type === "image" || field.type === "images" ? true : field.hidden })) };
      const rows = parsed.map((row, index) => {
        try {
          return { answers: validateAnswers(softForm, row.answers), submittedAt: row.submittedAt };
        } catch (error) {
          fail(400, `Row ${index + 1}: ${error instanceof HttpError ? error.message : "invalid answers."}`);
        }
      });
      return json(repo.importResponses(form, rows), 201);
    }
    if (resource === "responses" && id && method === "GET") {
      if (action === "csv") {
        const form = repo.getForm(id);
        const fields = repo.exportFields(form);
        const encoder = new TextEncoder();
        let offset = 0;
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(["Response ID", "Submitted At", ...fields.map(f => f.label)].map(csvEscape).join(",") + "\n"));
          },
          pull(controller) {
            const page = repo.responses(id, 500, offset);
            for (const row of page.rows) {
              const values = fields.map(f => ["image", "images"].includes(f.type) ? (row.answers[f.id] ? "Image available in response details" : "") : Array.isArray(row.answers[f.id]) ? (row.answers[f.id] as string[]).join("; ") : row.answers[f.id]);
              controller.enqueue(encoder.encode([row.id, row.submittedAt, ...values].map(csvEscape).join(",") + "\n"));
            }
            offset += page.rows.length;
            if (offset >= page.total || !page.rows.length) controller.close();
          },
        });
        return new Response(stream, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="responses.csv"', "Cache-Control": "no-store" } });
      }
      const url = new URL(request.url);
      const limit = Math.min(200, Math.max(1, Math.floor(Number(url.searchParams.get("limit")) || 50)));
      const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset")) || 0));
      return json(repo.searchResponses(id, limit, offset, (url.searchParams.get("search") || "").slice(0, 500),
        url.searchParams.get("sort") || "submittedAt", url.searchParams.get("direction") || "desc"));
    }
    if (resource === "ai" && method === "POST") {
      if (id === "refine") {
        const input = z.object({ form: formInput, prompt: z.string().trim().min(1).max(10000) }).parse(await body());
        const result = await refineForm(input.form, input.prompt);
        return json({ ...result, form: { ...result.form, surveyId: input.form.surveyId, version: input.form.version } });
      }
      if (id === "form") {
        const input = z.object({ prompt: z.string().max(10000), image: z.string().optional() }).parse(await body());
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
        }).parse(await body());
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
        }).parse(await body());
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
    return fail(404, "Endpoint not found.");
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    if (error instanceof z.ZodError) return json({ error: error.issues[0]?.message || "Invalid input." }, 400);
    console.error(JSON.stringify({ event: "api_error", message: error instanceof Error ? error.message : "Unknown error" }));
    return json({ error: "An internal error occurred." }, 500);
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
