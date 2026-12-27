import type { FieldType } from "./forms";
import type { ReportChart, ReportTable } from "./charts";

export type GeneralVariableType =
  | "categorical"
  | "continuous"
  | "rating"
  | "multiselect"
  | "opentext"
  | "id"
  | "empty"
  | "date"
  | "other";

export type GeneralAnalysisType =
  | "categorical"
  | "continuous"
  | "multiselect"
  | "agreement"
  | "reliability"
  | "compare"
  | "crosstab"
  | "paired"
  | "correlation"
  | "themes"
  | "themes_by_group";

export type GeneralDescribeChart = "hbar" | "generalbar" | "histogram" | "pie";

export interface GeneralChartChoice {
  value: GeneralDescribeChart;
  label: string;
}

export interface GeneralComparison {
  outcomeKey: string;
  compareWithKeys: string[];
}

export interface GeneralBrief {
  outcomeKeys: string[];
  compareWithKeys: string[];
  /** Variables described with a table and chart. Omitted on older reports, which describe every variable. */
  describeKeys?: string[];
  /** Chart type chosen for each described variable. */
  chartTypes?: Record<string, GeneralDescribeChart>;
  /** Separate outcome-and-group comparisons. Older reports use outcomeKeys and compareWithKeys instead. */
  comparisons?: GeneralComparison[];
}

export interface GeneralFieldChoice {
  key: string;
  label: string;
  type: FieldType;
  variableType: GeneralVariableType;
  kind: "numeric" | "category";
}

export interface GeneralDescribeChoice extends GeneralFieldChoice {
  suggestedChart: GeneralDescribeChart;
  chartChoices: GeneralChartChoice[];
  suggestionReason: string;
}

export interface GeneralPlannedAnalysis {
  type: GeneralAnalysisType;
  variables: string[];
  themes?: { name: string; keywords: string[] }[];
}

export interface GeneralCalculationPlan {
  source: "ai" | "code";
  analyses: GeneralPlannedAnalysis[];
  notes: string[];
}

export interface GeneralBlock {
  id: string;
  title: string;
  table: ReportTable;
  /** Lines shown directly under the table, such as test statistics. */
  notes: string[];
  summary: string;
  /** Additional labelled summary sentences, such as non-parametric or Spearman summaries. */
  extraSummaries: { label: string; text: string }[];
  chart?: ReportChart;
  figure?: string;
  /** Further charts shown after the first chart, such as the second chart of a combined before-and-after table. */
  extraCharts?: { chart: ReportChart; figure?: string }[];
  after: string[];
  extraTables?: ReportTable[];
  /** Numbers and phrases the narrative for this block may use. */
  evidence: string;
  strength: number;
}

export interface GeneralSection {
  id: string;
  number: string;
  title: string;
  intro: string[];
  blocks: GeneralBlock[];
  outro: string[];
}

export interface GeneralReport {
  details: {
    title: string;
    surveyName: string;
    preparedBy: string;
    preparedDate: string;
    respondents: number;
    filter: string;
    periodStart: string;
    periodEnd: string;
  };
  brief: GeneralBrief;
  plan: GeneralCalculationPlan;
  executive: {
    respondents: string;
    findings: string[];
    dataQuality: string;
  };
  background: {
    purpose: string;
    methods: string;
  };
  sections: GeneralSection[];
  conclusions: string[];
  recommendations: string[];
  appendix: ReportTable;
  narrativeSource: "ai" | "mixed" | "code";
}
