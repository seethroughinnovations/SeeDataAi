import { reportHistory } from "@/server/repositories/reports";
import { z } from "zod";
import { authenticated } from "@/server/auth";
import { HttpError, fail } from "@/server/errors";
import { json } from "@/server/http/response";
import { handleAi } from "@/server/routes/ai";
import { handleAnalytics } from "@/server/routes/analytics";
import { handleDataSources } from "@/server/routes/data-sources";
import { handleDocuments } from "@/server/routes/documents";
import { handleForms } from "@/server/routes/forms";
import { handleHealth } from "@/server/routes/health";
import { handlePublic } from "@/server/routes/public";
import { handleResponses } from "@/server/routes/responses";
import { handleSession } from "@/server/routes/session";
import { handleSurveys } from "@/server/routes/surveys";
import { handleWorkspace } from "@/server/routes/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(request: Request, context: { params: Promise<{ path: string[] }> }) {
  try {
    const { path } = await context.params;
    const [resource, id, action] = path;
    const method = request.method;
    if (method !== "GET") {
      const origin = request.headers.get("origin");
      if (origin && new URL(origin).host !== new URL(request.url).host) fail(403, "Invalid request origin.");
    }
    if (resource === "health" && method === "GET") return await handleHealth();
    if (resource === "session") return await handleSession(request, method);
    if (resource === "public" && id) return await handlePublic(request, method, id, action);
    if (!(await authenticated(request))) fail(401, "Sign in to access the workspace.");
    if (resource === "reports" && id && method === "GET") return json(await reportHistory(id, action));
    if (resource === "workspace" && method === "GET") return await handleWorkspace();
    if (resource === "analytics" && id && method === "GET") return await handleAnalytics(request, id, action);
    if (resource === "documents") {
      const response = await handleDocuments(request, method, id, action);
      if (response) return response;
    }
    if (resource === "surveys") {
      const response = await handleSurveys(request, method, id, action);
      if (response) return response;
    }
    if (resource === "forms") {
      const response = await handleForms(request, method, id);
      if (response) return response;
    }
    if (resource === "data-sources" && id) {
      const response = await handleDataSources(request, method, id, action);
      if (response) return response;
    }
    if (resource === "responses" && id) {
      const response = await handleResponses(request, method, id, action);
      if (response) return response;
    }
    if (resource === "ai" && method === "POST") {
      const response = await handleAi(request, id, action);
      if (response) return response;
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
