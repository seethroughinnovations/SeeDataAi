import { ROW_LIMIT } from "@/lib/row-limit";
import { json } from "@/server/http/response";
import * as repo from "@/server/repositories";
import type { Form, Workspace } from "@/lib/types";

type Page = Awaited<ReturnType<typeof repo.responses>>;

export async function analysisUnits(workspace: Workspace, surveyId: string, formId: string | null, sourceId?: string | null) {
  if (sourceId) {
    const source = workspace.dataSources.find(item => item.surveyId === surveyId && item.id === sourceId);
    if (!source) return { forms: [] as Form[], units: [] as { form: Form; page: Page }[] };
    const form = repo.dataSourceAsForm(source);
    return { forms: [form], units: [{ form, page: await repo.dataRows(source.id, ROW_LIMIT, 0) }] };
  }
  const forms = workspace.forms.filter(f => f.surveyId === surveyId && (!formId || f.id === formId));
  const sources = formId ? [] : workspace.dataSources.filter(source => source.surveyId === surveyId);
  const units = await Promise.all([
    ...forms.map(async form => ({ form, page: await repo.responses(form.id, ROW_LIMIT, 0) })),
    ...sources.map(async source => ({ form: repo.dataSourceAsForm(source), page: await repo.dataRows(source.id, ROW_LIMIT, 0) })),
  ]);
  // Each page is already newest first. Apply one shared budget across sources.
  const newest = units.flatMap(unit => unit.page.rows.map(row => ({ unit, row })))
    .sort((a, b) => b.row.submittedAt.localeCompare(a.row.submittedAt))
    .slice(0, ROW_LIMIT);
  const counts = new Map<typeof units[number], number>();
  for (const { unit } of newest) counts.set(unit, (counts.get(unit) ?? 0) + 1);
  for (const unit of units) unit.page.rows.length = counts.get(unit) ?? 0;
  return { forms, units };
}

export async function handleAnalytics(request: Request, id: string, action?: string) {
  const url = new URL(request.url);
  if (action === "activity") {
    const limit = Math.min(100, Math.max(1, Math.floor(Number(url.searchParams.get("limit")) || 25)));
    const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset")) || 0));
    return json(await repo.linkActivity(id, {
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
  return json(await repo.linkTracking(id, rangeDays, formId || null));
}
