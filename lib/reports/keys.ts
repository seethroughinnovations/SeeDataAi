import { reportTypes, type Report, type ReportType } from "@/lib/types";

export function reportScopePrefix(formId: string | null | undefined, surveyId: string, sourceId?: string | null) {
  if (sourceId) return `source_${sourceId}`;
  return formId ? `form_${formId}` : `survey_${surveyId}`;
}

export function reportStorageId(prefix: string, type: ReportType) {
  return `${prefix}_${type}`;
}

/** Resolve a saved report for a scope + type, including legacy single-key IDs. */
export function findReport(reports: Record<string, Report>, prefix: string, type: ReportType): Report | undefined {
  const typed = reports[reportStorageId(prefix, type)];
  if (typed) return typed;
  const legacy = reports[prefix];
  if (!legacy) return undefined;
  const legacyType = legacy.data.reportType || "descriptive";
  return legacyType === type ? legacy : undefined;
}

export function hasAnyReport(reports: Record<string, Report>, prefix: string) {
  if (reports[prefix]) return true;
  return (Object.keys(reportTypes) as ReportType[]).some(type => reports[reportStorageId(prefix, type)]);
}

export const reportTypeShort: Record<ReportType, string> = {
  descriptive: "Descriptive",
  general: "General",
  inferential: "Inferential",
  qualitative: "Qualitative",
  quantitative: "Quantitative",
};
