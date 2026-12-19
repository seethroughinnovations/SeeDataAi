import type { Answer, Field } from "./forms";
import type { Report } from "./reports";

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
export interface DataRow {
  id: string;
  surveyId: string;
  sourceId: string;
  submittedAt: string;
  answers: Record<string, Answer>;
}
export interface ResponseRecord {
  id: string;
  surveyId: string;
  formId: string;
  submittedAt: string;
  answers: Record<string, Answer>;
  fields?: Field[];
}
export interface Workspace { surveys: Survey[]; forms: Form[]; dataSources: DataSource[]; reports: Record<string, Report>; counts: Record<string, number>; sourceCounts: Record<string, number> }
