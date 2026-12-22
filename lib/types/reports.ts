import type { InferentialBrief, InferentialReport } from "./inferential";
import type { GeneralBrief, GeneralReport } from "./general";
import type { ReportChart, ReportTable } from "./charts";

export const reportTypes = {
  descriptive: "Descriptive Statistical Analysis",
  general: "General Survey Report",
  inferential: "Inferential Statistical Analysis",
  qualitative: "Qualitative Report",
  quantitative: "Quantitative Report",
} as const;
export type ReportType = keyof typeof reportTypes;
export type { ReportChart, ReportChartSeries, ReportTable } from "./charts";
export interface ReportData {
  reportType?: ReportType;
  reportTitle: string;
  subtitle: string;
  executiveSummary: string;
  kpis: { label: string; value: string; delta: string; sentiment: string; context: string }[];
  charts: ReportChart[];
  tables: ReportTable[];
  keyFindings: { title: string; sentiment: string; detail: string; evidence: string }[];
  recommendations: { title: string; priority: string; owner: string; action: string; expectedImpact: string }[];
  inferential?: InferentialReport;
  inferentialBrief?: InferentialBrief;
  general?: GeneralReport;
  generalBrief?: GeneralBrief;
}
export interface Report { id: string; surveyId: string; formId: string | null; generatedAt: string; responseCount: number; data: ReportData }
