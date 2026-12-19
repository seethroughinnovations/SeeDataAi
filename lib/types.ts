export const fieldTypes = ["text", "textarea", "number", "email", "select", "radio", "checkbox", "rating", "date", "datetime", "date_range", "phone", "location", "geolocation", "image", "images"] as const;
export type FieldType = typeof fieldTypes[number];
export type ConditionOperator = "equals" | "not_equals" | "contains" | "greater_than" | "less_than" | "greater_than_or_equal" | "less_than_or_equal" | "is_empty" | "is_answered";
export interface Condition { fieldId: string; operator: ConditionOperator; value?: string; valueType?: "date" }
export interface Field {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  step?: number;
  hidden?: boolean;
  defaultMode?: "fixed" | "open_date";
  defaultValue?: Answer;
  placeholder?: string;
  helpText?: string;
  options?: string[];
  visibility?: { match: "all" | "any"; conditions: Condition[] };
  stepVisibility?: { match: "all" | "any"; conditions: Condition[] };
}
export interface Survey { id: string; name: string; description: string; createdAt: string }
export interface Form {
  id: string;
  surveyId: string;
  title: string;
  description: string;
  fields: Field[];
  createdAt: string;
  version: number;
}
export interface DataSource {
  id: string;
  surveyId: string;
  title: string;
  description: string;
  fields: Field[];
  createdAt: string;
}
export type Answer = string | number | string[];
export interface DataRow {
  id: string;
  surveyId: string;
  sourceId: string;
  submittedAt: string;
  answers: Record<string, Answer>;
}
export const reportTypes = {
  descriptive: "Descriptive Statistical Analysis",
  inferential: "Inferential Statistical Analysis",
  qualitative: "Qualitative Report",
  quantitative: "Quantitative Report",
} as const;
export type ReportType = keyof typeof reportTypes;
export interface ResponseRecord {
  id: string;
  surveyId: string;
  formId: string;
  submittedAt: string;
  answers: Record<string, Answer>;
  fields?: Field[];
}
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
export interface InferentialDetails {
  title: string;
  programme: string;
  organisation: string;
  studyDesign: string;
  periodStart: string;
  periodEnd: string;
  preparedBy: string;
  preparedDate: string;
  software: string;
}
export interface InferentialHypothesis { id: string; question: string; h0: string; h1: string }
export interface InferentialHypothesisResult { hypothesis: string; result: string; decision: string }
export interface InferentialRecommendation { recommendation: string; basedOn: string; forWhom: string; priority: string; when: string }
export interface InferentialResultSection {
  id: string;
  title: string;
  tables: ReportTable[];
  charts: ReportChart[];
  reading: string;
  notes?: string[];
}
export interface InferentialReport {
  details: InferentialDetails;
  executive: {
    question: string;
    designAndSample: string;
    mainResults: ReportTable;
    plainWords: string;
    recommendations: string[];
  };
  background: { text: string; hypotheses: InferentialHypothesis[] };
  design: { table: ReportTable; comparability: string };
  preparation: {
    cleaning: string;
    significance: string;
    whichTest: ReportTable;
    assumptions: ReportTable;
    effectSizes: string;
  };
  results: {
    sampleProfile: { table: ReportTable; charts: ReportChart[] };
    sections: InferentialResultSection[];
  };
  interpretation: {
    summary: string;
    hypotheses: InferentialHypothesisResult[];
    statisticalVsPractical: string;
    possibleExplanations: string;
  };
  conclusions: string[];
  recommendations: InferentialRecommendation[];
  limitations: string[];
  annexes: string[];
}
export interface InferentialBrief {
  objective: string;
  outcomeKeys: string[];
  compareWithKeys: string[];
}
export interface InferentialFieldChoice {
  key: string;
  label: string;
  type: FieldType;
  kind: "numeric" | "category";
}
export interface InferentialSuggestion {
  id: string;
  label: string;
  detail: string;
  objective?: string;
  outcomeKeys?: string[];
  compareWithKeys?: string[];
}
export interface InferentialBriefTurn {
  step: "objective" | "comparisons" | "ready";
  message: string;
  suggestions: InferentialSuggestion[];
  fields: { outcomes: InferentialFieldChoice[]; compareWith: InferentialFieldChoice[] };
  brief?: InferentialBrief;
  ready: boolean;
}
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
}
export interface Report { id: string; surveyId: string; formId: string | null; generatedAt: string; responseCount: number; data: ReportData }
export interface Workspace { surveys: Survey[]; forms: Form[]; dataSources: DataSource[]; reports: Record<string, Report>; counts: Record<string, number>; sourceCounts: Record<string, number> }

export interface DocumentBlock {
  id: string; type: "text" | "table" | "chart" | "stat"; title: string; text: string;
  style?: "paragraph" | "heading" | "bullet";
  stat?: { value: string; context: string; delta: string; sentiment: string };
  headers?: string[]; rows?: string[][];
  chart?: { type: string; labels: string[]; values: number[]; metricLabel: string; series?: ReportChartSeries[]; errors?: number[] };
}
export interface WorkspaceDocument { id: string; title: string; blocks: DocumentBlock[]; version: number; createdAt: string; updatedAt: string }

export type LinkEventType = "view" | "start" | "submit";
export interface LinkEventInput {
  type: LinkEventType;
  visitorKey?: string;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  userAgent?: string;
}
export interface LinkFormStats {
  formId: string;
  title: string;
  views: number;
  starts: number;
  submits: number;
  uniqueVisitors: number;
  conversionRate: number;
  startRate: number;
}
export interface LinkSeriesPoint {
  date: string;
  views: number;
  starts: number;
  submits: number;
}
export interface LinkBreakdownItem {
  label: string;
  value: number;
}
export interface LinkTrackingDashboard {
  surveyId: string;
  rangeDays: number | null;
  totals: {
    views: number;
    starts: number;
    submits: number;
    uniqueVisitors: number;
    conversionRate: number;
    startRate: number;
  };
  series: LinkSeriesPoint[];
  forms: LinkFormStats[];
  referrers: LinkBreakdownItem[];
  devices: LinkBreakdownItem[];
  sources: LinkBreakdownItem[];
  recent: LinkActivityEvent[];
}

export interface LinkActivityEvent {
  id: string;
  formId: string;
  formTitle: string;
  type: LinkEventType;
  at: string;
  referrer: string;
  source: string;
  device: string;
}

export interface LinkActivityPage {
  total: number;
  rows: LinkActivityEvent[];
}
