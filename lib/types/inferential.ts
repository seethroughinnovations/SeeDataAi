import type { FieldType } from "./forms";
import type { ReportChart, ReportTable } from "./charts";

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
