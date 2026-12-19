export interface ReportChartSeries { name: string; values: number[]; errors?: number[] }
export interface ReportChart {
  title: string;
  subtitle: string;
  type: string;
  metricLabel: string;
  labels: string[];
  values: number[];
  insight: string;
  series?: ReportChartSeries[];
  errors?: number[];
}
export interface ReportTable { title: string; description: string; headers: string[]; rows: string[][] }
