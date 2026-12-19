import type {
  InferentialBrief, InferentialHypothesis, InferentialReport, InferentialResultSection, ReportChart, ReportTable,
} from "@/lib/types";
import type { CategoryField, InferentialDataset, NumericField, Row } from "./dataset";

export interface InferentialContext {
  dataset: InferentialDataset;
  rows: Row[];
  analysed: number;
  total: number;
  numeric: NumericField[];
  categories: CategoryField[];
  brief?: InferentialBrief;
  selectedNumeric: NumericField[];
  selectedOutcomes: NumericField[];
  selectedCompareCategories: CategoryField[];
  selectedOutcomeCategories: CategoryField[];
  outcomes: NumericField[];
  grouping?: CategoryField;
  groupings: CategoryField[];
  selectedKeys: Set<string>;
  pairs: { pre: NumericField; post: NumericField; label: string }[];
  period: { start: string; end: string };
  titleBase: string;
  generatedDate: string;
  tests: { name: string; p: number }[];
  assumptions: string[][];
  hypotheses: InferentialHypothesis[];
  hypothesisResults: InferentialReport["interpretation"]["hypotheses"];
  sections: InferentialResultSection[];
  mainRows: string[][];
  limitations: string[];
  profile: { table: ReportTable; charts: ReportChart[] };
  reliabilityRows: string[][];
}
