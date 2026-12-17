/** Workspace path routes — readable URLs for deep links and sharing (no hash). */

export type WorkspaceTab = "forms" | "responses" | "builder" | "report" | "generate" | "dashboard";
export type WorkspaceHub = "surveys" | "documents" | "workspace";

export type ParsedRoute = {
  hub: WorkspaceHub;
  surveyId: string;
  formId: string;
  tab: WorkspaceTab;
};

const TABS = new Set<string>(["forms", "responses", "builder", "report", "generate", "dashboard", "links"]);

function asTab(value: string | undefined, fallback: WorkspaceTab): WorkspaceTab {
  if (!value) return fallback;
  if (value === "links") return "dashboard";
  if (TABS.has(value) && value !== "links") return value as WorkspaceTab;
  return fallback;
}

function decodePart(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

/** Build a clean pathname. Never emits empty segments (no `//`). */
export function workspacePath(
  hub: WorkspaceHub,
  surveyId: string,
  formId: string,
  tab: WorkspaceTab,
): string {
  if (hub === "documents") return "/documents";
  if (hub !== "workspace" || !surveyId) return "/surveys";

  const base = `/surveys/${encodeURIComponent(surveyId)}`;
  if (!formId) {
    if (tab === "dashboard") return base;
    if (tab === "forms") return `${base}/forms`;
    if (tab === "report") return `${base}/report`;
    if (tab === "generate") return `${base}/generate`;
    return base;
  }

  const formBase = `${base}/forms/${encodeURIComponent(formId)}`;
  if (tab === "builder" || tab === "report") return `${formBase}/${tab}`;
  return formBase;
}

/**
 * Parse a pathname (or legacy hash). Accepts `/surveys/...` and legacy
 * `#/{surveyId}/{formId?}/{tab}` (including empty form → `//tab`).
 */
export function parseWorkspacePath(pathOrHash: string): ParsedRoute {
  const raw = pathOrHash
    .replace(/^#/, "")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
  if (!raw) return { hub: "surveys", surveyId: "", formId: "", tab: "forms" };

  const segments = raw.split("/").map(decodePart);

  if (segments[0] === "documents") {
    return { hub: "documents", surveyId: "", formId: "", tab: "forms" };
  }

  if (segments[0] === "surveys") {
    const surveyId = segments[1] || "";
    if (!surveyId) return { hub: "surveys", surveyId: "", formId: "", tab: "forms" };

    if (segments[2] === "forms" && segments[3]) {
      const formId = segments[3];
      const tab = asTab(segments[4], "responses");
      return { hub: "workspace", surveyId, formId, tab: tab === "forms" ? "responses" : tab };
    }

    const view = segments[2];
    if (view === "forms") return { hub: "workspace", surveyId, formId: "", tab: "forms" };
    if (view === "report") return { hub: "workspace", surveyId, formId: "", tab: "report" };
    if (view === "generate") return { hub: "workspace", surveyId, formId: "", tab: "generate" };
    return { hub: "workspace", surveyId, formId: "", tab: "dashboard" };
  }

  // Legacy hash shape: /{surveyId}/[formId]/[tab]
  const surveyId = segments[0];
  if (!surveyId || surveyId === "surveys") {
    return { hub: "surveys", surveyId: "", formId: "", tab: "forms" };
  }

  const rest = segments.slice(1).filter(s => s !== "");
  if (rest.length === 0) {
    return { hub: "workspace", surveyId, formId: "", tab: "dashboard" };
  }
  if (rest.length === 1 && TABS.has(rest[0])) {
    return { hub: "workspace", surveyId, formId: "", tab: asTab(rest[0], "dashboard") };
  }
  if (rest.length === 1) {
    return { hub: "workspace", surveyId, formId: rest[0], tab: "responses" };
  }
  return {
    hub: "workspace",
    surveyId,
    formId: rest[0],
    tab: asTab(rest[1], "responses"),
  };
}

/** @deprecated Use parseWorkspacePath */
export const parseWorkspaceHash = parseWorkspacePath;

/** Public respondent form URL (path, not hash). */
export function publicFormPath(surveyId: string, formId: string) {
  return `/form/${encodeURIComponent(surveyId)}/${encodeURIComponent(formId)}`;
}

export function publicFormUrl(origin: string, surveyId: string, formId: string) {
  return `${origin}${publicFormPath(surveyId, formId)}`;
}
