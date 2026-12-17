import { z } from "zod";
import { authenticated, login, logout } from "../../../server/auth";
import { db } from "../../../server/db";
import { HttpError, fail } from "../../../server/errors";
import * as repo from "../../../server/repository";
import { formInput, surveyInput, validateAnswers } from "../../../server/validation";
import { generateForm, generateReport, generateSamples, refineForm } from "../../../server/gemini";
import type { Form } from "../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const documentBlock = z.object({
  id: z.string().min(1).max(100), type: z.enum(["text", "table", "chart", "stat"]), title: z.string().max(10000), text: z.string().max(100000),
  style: z.enum(["paragraph", "heading", "bullet"]).optional(),
  stat: z.object({ value: z.string().max(10000), context: z.string().max(10000), delta: z.string().max(10000), sentiment: z.string().max(10000) }).optional(),
  headers: z.array(z.string().max(10000)).max(100).optional(), rows: z.array(z.array(z.string().max(10000)).max(100)).max(1000).optional(),
  chart: z.object({ type: z.string().max(100), labels: z.array(z.string().max(10000)).max(1000), values: z.array(z.number()).max(1000), metricLabel: z.string().max(10000) }).optional(),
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
      if (method === "POST" || method === "PUT") {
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
        const escape = (value: unknown) => {
          let text = String(value ?? "");
          if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
          return '"' + text.replace(/"/g, '""') + '"';
        };
        const encoder = new TextEncoder();
        let offset = 0;
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(["Response ID", "Submitted At", ...fields.map(f => f.label)].map(escape).join(",") + "\n"));
          },
          pull(controller) {
            const page = repo.responses(id, 500, offset);
            for (const row of page.rows) {
              const values = fields.map(f => ["image", "images"].includes(f.type) ? (row.answers[f.id] ? "Image available in response details" : "") : Array.isArray(row.answers[f.id]) ? (row.answers[f.id] as string[]).join("; ") : row.answers[f.id]);
              controller.enqueue(encoder.encode([row.id, row.submittedAt, ...values].map(escape).join(",") + "\n"));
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
      if (id === "report") {
        const input = z.object({ surveyId: z.string(), formId: z.string().nullable(), reportType: z.enum(["descriptive", "inferential", "qualitative", "quantitative"]).default("descriptive") }).parse(await body());
        const workspace = repo.workspace();
        if (!workspace.surveys.some(s => s.id === input.surveyId)) fail(404, "Survey not found.");
        const forms = workspace.forms.filter(f => f.surveyId === input.surveyId && (!input.formId || f.id === input.formId));
        if (!forms.length) fail(404, "No matching forms.");
        const dataset = forms.map(f => {
          const page = repo.responses(f.id, 60, 0);
          const samples = page.rows.map(r => Object.fromEntries(Object.entries(r.answers).map(([key, value]) =>
            [key, ["image", "images"].includes(f.fields.find(field => field.id === key)?.type || "") ? "[image omitted]" : typeof value === "string" ? value.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[redacted]").slice(0, 2000) : value])));
          return { title: f.title, fields: f.fields, total: page.total, samples };
        });
        const count = dataset.reduce((sum, f) => sum + f.total, 0);
        if (!count) fail(400, "Collect responses before generating a report.");
        const data = await generateReport(dataset, input.reportType);
        const prefix = input.formId ? `form_${input.formId}` : `survey_${input.surveyId}`;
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
