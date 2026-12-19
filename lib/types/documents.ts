import type { ReportChartSeries } from "./charts";

export interface DocumentBlock {
  id: string; type: "text" | "table" | "chart" | "stat"; title: string; text: string;
  style?: "paragraph" | "heading" | "bullet";
  stat?: { value: string; context: string; delta: string; sentiment: string };
  headers?: string[]; rows?: string[][];
  chart?: { type: string; labels: string[]; values: number[]; metricLabel: string; series?: ReportChartSeries[]; errors?: number[] };
}
export interface WorkspaceDocument { id: string; title: string; blocks: DocumentBlock[]; version: number; createdAt: string; updatedAt: string }
