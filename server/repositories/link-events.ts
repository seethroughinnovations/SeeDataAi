import { randomUUID } from "node:crypto";
import { db, type BatchStatement } from "@/server/db";
import { fail } from "@/server/errors";
import type {
  Form, LinkActivityEvent, LinkActivityPage, LinkEventInput, LinkEventType, LinkTrackingDashboard,
} from "@/lib/types";

function deviceFromUa(ua: string): string {
  const value = ua.toLowerCase();
  if (!value) return "unknown";
  if (/bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram/i.test(value)) return "bot";
  if (/ipad|tablet|kindle|playbook|silk|(android(?!.*mobile))/i.test(value)) return "tablet";
  if (/mobi|iphone|ipod|android|windows phone|opera mini/i.test(value)) return "mobile";
  return "desktop";
}

function hostLabel(referrer: string): string {
  if (!referrer) return "Direct";
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, "");
    return host || "Direct";
  } catch {
    return "Direct";
  }
}

export function linkEventStatement(form: Form, input: LinkEventInput, at = new Date().toISOString()): BatchStatement {
  const type = input.type;
  if (!["view", "start", "submit"].includes(type)) fail(400, "Invalid event type.");
  const userAgent = String(input.userAgent || "").slice(0, 500);
  return {
    sql: "INSERT INTO link_events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    params: [
      randomUUID(),
      form.surveyId,
      form.id,
      type,
      at,
      String(input.visitorKey || "").slice(0, 100),
      String(input.referrer || "").slice(0, 500),
      String(input.utmSource || "").slice(0, 100),
      String(input.utmMedium || "").slice(0, 100),
      String(input.utmCampaign || "").slice(0, 100),
      userAgent,
      deviceFromUa(userAgent),
    ],
  };
}

export async function insertLinkEvent(form: Form, input: LinkEventInput, at = new Date().toISOString()) {
  const statement = linkEventStatement(form, input, at);
  await (await db()).prepare(statement.sql).run(...(statement.params || []));
  return { ok: true };
}

function rate(part: number, whole: number) {
  return whole ? Math.round((part / whole) * 1000) / 10 : 0;
}

function topCounts(rows: { label: string; value: number }[], limit = 6) {
  return rows
    .filter(row => row.label && row.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

export async function linkTracking(surveyId: string, rangeDays: number | null, formId?: string | null): Promise<LinkTrackingDashboard> {
  const database = await db();
  if (!(await database.prepare("SELECT 1 FROM surveys WHERE id = ?").get(surveyId))) fail(404, "Survey not found.");
  const forms = (await database.prepare("SELECT id, title FROM forms WHERE surveyId = ? ORDER BY createdAt DESC").all(surveyId)) as { id: string; title: string }[];
  const titles = Object.fromEntries(forms.map(f => [f.id, f.title]));
  const since = rangeDays ? new Date(Date.now() - rangeDays * 86400000).toISOString() : null;
  const clauses = ["surveyId = ?"];
  const params: (string | number | null)[] = [surveyId];
  if (since) { clauses.push("at >= ?"); params.push(since); }
  if (formId) {
    if (!titles[formId]) fail(404, "Form not found.");
    clauses.push("formId = ?");
    params.push(formId);
  }
  const where = clauses.join(" AND ");
  const bind = [...params] as [string, ...string[]];
  const totalsRow = await database.prepare(`
    SELECT
      SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END) AS views,
      SUM(CASE WHEN type = 'start' THEN 1 ELSE 0 END) AS starts,
      SUM(CASE WHEN type = 'submit' THEN 1 ELSE 0 END) AS submits,
      COUNT(DISTINCT CASE WHEN visitorKey != '' THEN visitorKey END) AS uniqueVisitors
    FROM link_events WHERE ${where}
  `).get(...bind) as Record<string, number | null>;
  const views = Number(totalsRow?.views || 0);
  const starts = Number(totalsRow?.starts || 0);
  const submits = Number(totalsRow?.submits || 0);
  const uniqueVisitors = Number(totalsRow?.uniqueVisitors || 0);

  const formRows = await database.prepare(`
    SELECT formId,
      SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END) AS views,
      SUM(CASE WHEN type = 'start' THEN 1 ELSE 0 END) AS starts,
      SUM(CASE WHEN type = 'submit' THEN 1 ELSE 0 END) AS submits,
      COUNT(DISTINCT CASE WHEN visitorKey != '' THEN visitorKey END) AS uniqueVisitors
    FROM link_events WHERE ${where}
    GROUP BY formId
  `).all(...bind) as { formId: string; views: number; starts: number; submits: number; uniqueVisitors: number }[];
  const byForm = Object.fromEntries(formRows.map(row => [row.formId, row]));
  const formStats = (formId ? forms.filter(f => f.id === formId) : forms).map(f => {
    const row = byForm[f.id];
    const fViews = Number(row?.views || 0);
    const fStarts = Number(row?.starts || 0);
    const fSubmits = Number(row?.submits || 0);
    return {
      formId: f.id,
      title: f.title,
      views: fViews,
      starts: fStarts,
      submits: fSubmits,
      uniqueVisitors: Number(row?.uniqueVisitors || 0),
      conversionRate: rate(fSubmits, fViews),
      startRate: rate(fStarts, fViews),
    };
  });

  const dayCount = rangeDays || 30;
  const seriesMap = new Map<string, { views: number; starts: number; submits: number }>();
  for (let i = dayCount - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    seriesMap.set(day, { views: 0, starts: 0, submits: 0 });
  }
  const seriesRows = await database.prepare(`
    SELECT substr(at, 1, 10) AS day, type, COUNT(*) AS count
    FROM link_events WHERE ${where}
    GROUP BY day, type
  `).all(...bind) as { day: string; type: LinkEventType; count: number }[];
  for (const row of seriesRows) {
    const bucket = seriesMap.get(row.day) || { views: 0, starts: 0, submits: 0 };
    if (row.type === "view") bucket.views = Number(row.count);
    if (row.type === "start") bucket.starts = Number(row.count);
    if (row.type === "submit") bucket.submits = Number(row.count);
    seriesMap.set(row.day, bucket);
  }
  const series = [...seriesMap.entries()].map(([date, counts]) => ({ date, ...counts }));

  const referrerMap: Record<string, number> = {};
  for (const row of await database.prepare(`
    SELECT referrer AS label, COUNT(*) AS value FROM link_events
    WHERE ${where} AND type = 'view' GROUP BY referrer
  `).all(...bind) as { label: string; value: number }[]) {
    const label = hostLabel(String(row.label || ""));
    referrerMap[label] = (referrerMap[label] || 0) + Number(row.value);
  }

  const devices = topCounts((await database.prepare(`
    SELECT device AS label, COUNT(*) AS value FROM link_events
    WHERE ${where} AND type = 'view' GROUP BY device
  `).all(...bind) as { label: string; value: number }[]).map(row => ({
    label: String(row.label || "unknown"),
    value: Number(row.value),
  })));

  const sources = topCounts((await database.prepare(`
    SELECT CASE WHEN utmSource != '' THEN utmSource ELSE 'none' END AS label, COUNT(*) AS value
    FROM link_events WHERE ${where} AND type = 'view' GROUP BY label
  `).all(...bind) as { label: string; value: number }[]).map(row => ({
    label: row.label === "none" ? "No UTM" : String(row.label),
    value: Number(row.value),
  })));

  const recent = (await database.prepare(`
    SELECT id, formId, type, at, referrer, utmSource, device
    FROM link_events WHERE ${where}
    ORDER BY at DESC LIMIT 8
  `).all(...bind) as {
    id: string; formId: string; type: LinkEventType; at: string; referrer: string; utmSource: string; device: string;
  }[]).map(row => mapActivityRow(row, titles));

  return {
    surveyId,
    rangeDays,
    totals: {
      views,
      starts,
      submits,
      uniqueVisitors,
      conversionRate: rate(submits, views),
      startRate: rate(starts, views),
    },
    series,
    forms: formStats,
    referrers: topCounts(Object.entries(referrerMap).map(([label, value]) => ({ label, value }))),
    devices,
    sources,
    recent,
  };
}

function mapActivityRow(row: {
  id: string; formId: string; type: LinkEventType; at: string; referrer: string; utmSource: string; device: string;
}, titles: Record<string, string>): LinkActivityEvent {
  return {
    id: row.id,
    formId: row.formId,
    formTitle: titles[row.formId] || "Form",
    type: row.type,
    at: row.at,
    referrer: hostLabel(row.referrer),
    source: row.utmSource || "Direct",
    device: row.device || "unknown",
  };
}

export async function linkActivity(
  surveyId: string,
  options: {
    limit: number;
    offset: number;
    search?: string;
    from?: string | null;
    to?: string | null;
    formId?: string | null;
    type?: string | null;
  },
): Promise<LinkActivityPage> {
  const database = await db();
  if (!(await database.prepare("SELECT 1 FROM surveys WHERE id = ?").get(surveyId))) fail(404, "Survey not found.");
  const forms = (await database.prepare("SELECT id, title FROM forms WHERE surveyId = ?").all(surveyId)) as { id: string; title: string }[];
  const titles = Object.fromEntries(forms.map(f => [f.id, f.title]));
  const clauses = ["e.surveyId = ?"];
  const params: string[] = [surveyId];
  if (options.formId) {
    if (!titles[options.formId]) fail(404, "Form not found.");
    clauses.push("e.formId = ?");
    params.push(options.formId);
  }
  if (options.type && ["view", "start", "submit"].includes(options.type)) {
    clauses.push("e.type = ?");
    params.push(options.type);
  }
  if (options.from) {
    clauses.push("e.at >= ?");
    params.push(new Date(options.from).toISOString());
  }
  if (options.to) {
    const end = new Date(options.to);
    end.setHours(23, 59, 59, 999);
    clauses.push("e.at <= ?");
    params.push(end.toISOString());
  }
  const search = (options.search || "").trim();
  if (search) {
    const pattern = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
    clauses.push(`(
      e.type LIKE ? ESCAPE '\\' OR e.referrer LIKE ? ESCAPE '\\' OR e.utmSource LIKE ? ESCAPE '\\' OR e.device LIKE ? ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM forms f WHERE f.id = e.formId AND f.title LIKE ? ESCAPE '\\')
    )`);
    params.push(pattern, pattern, pattern, pattern, pattern);
  }
  const where = clauses.join(" AND ");
  const bind = [...params] as [string, ...string[]];
  const total = Number((await database.prepare(`SELECT COUNT(*) AS count FROM link_events e WHERE ${where}`).get(...bind))?.count || 0);
  const rows = (await database.prepare(`
    SELECT e.id, e.formId, e.type, e.at, e.referrer, e.utmSource, e.device
    FROM link_events e WHERE ${where}
    ORDER BY e.at DESC, e.id DESC LIMIT ? OFFSET ?
  `).all(...bind, options.limit, options.offset) as {
    id: string; formId: string; type: LinkEventType; at: string; referrer: string; utmSource: string; device: string;
  }[]).map(row => mapActivityRow(row, titles));
  return { total, rows };
}
