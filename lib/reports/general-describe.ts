import type { GeneralBrief, GeneralChartChoice, GeneralDescribeChart, GeneralVariableType } from "@/lib/types";

export const DESCRIBE_TYPES: GeneralVariableType[] = ["categorical", "continuous", "rating", "multiselect", "opentext"];
export const DISCRETE_VALUE_LIMIT = 15;
/** Pie charts are offered when a categorical variable has fewer than this many values. */
export const PIE_VALUE_LIMIT = 5;

export const GENERAL_CHART_LABELS: Record<GeneralDescribeChart, string> = {
  hbar: "Horizontal bar",
  generalbar: "Column chart",
  histogram: "Histogram",
  pie: "Pie chart",
};

/** Whole-number variables with few distinct values, such as age, grade and family size. */
export function isDiscreteNumbers(values: number[]) {
  if (!values.length || !values.every(value => Number.isInteger(value))) return false;
  const distinct = new Set(values).size;
  return distinct >= 1 && distinct <= DISCRETE_VALUE_LIMIT;
}

export function pieChartAllowed(variableType: GeneralVariableType, categoryCount: number) {
  return variableType === "categorical" && categoryCount >= 2 && categoryCount < PIE_VALUE_LIMIT;
}

export function describeChartSpec(variableType: GeneralVariableType, discrete: boolean, categoryCount = 0): {
  suggestedChart: GeneralDescribeChart;
  chartChoices: GeneralChartChoice[];
  suggestionReason: string;
} {
  if (variableType === "continuous" && discrete) {
    return {
      suggestedChart: "generalbar",
      chartChoices: [
        { value: "generalbar", label: "Column chart, one bar for each value" },
        { value: "hbar", label: "Horizontal bar" },
        { value: "histogram", label: "Histogram" },
      ],
      suggestionReason: "Suggested: column chart, because this variable has a small number of whole-number values.",
    };
  }
  if (variableType === "continuous") {
    return {
      suggestedChart: "histogram",
      chartChoices: [
        { value: "histogram", label: "Histogram" },
        { value: "generalbar", label: "Column chart of the same bins" },
      ],
      suggestionReason: "Suggested: histogram, because this variable has many values.",
    };
  }
  const reason = variableType === "rating"
    ? "Suggested: horizontal bar of this item’s answers."
    : "Suggested: horizontal bar.";
  const chartChoices: GeneralChartChoice[] = [
    { value: "hbar", label: "Horizontal bar" },
    { value: "generalbar", label: "Column chart" },
  ];
  if (pieChartAllowed(variableType, categoryCount)) {
    chartChoices.push({ value: "pie", label: "Pie chart" });
  }
  return {
    suggestedChart: "hbar",
    chartChoices,
    suggestionReason: pieChartAllowed(variableType, categoryCount)
      ? `${reason} Pie chart is also available because this variable has fewer than ${PIE_VALUE_LIMIT} values.`
      : reason,
  };
}

export function allowedDescribeCharts(variableType: GeneralVariableType, discrete: boolean, categoryCount = 0) {
  return describeChartSpec(variableType, discrete, categoryCount).chartChoices.map(choice => choice.value);
}

export function resolvedDescribeChart(
  brief: GeneralBrief | undefined,
  key: string,
  variableType: GeneralVariableType,
  discrete: boolean,
  categoryCount = 0,
): GeneralDescribeChart {
  const spec = describeChartSpec(variableType, discrete, categoryCount);
  const requested = brief?.chartTypes?.[key];
  if (requested && spec.chartChoices.some(choice => choice.value === requested)) return requested as GeneralDescribeChart;
  return spec.suggestedChart;
}

export function chartKindLabel(type: string) {
  if (type === "generalbar") return "Column chart";
  if (type === "histogram") return "Histogram";
  if (type === "hbar") return "Horizontal bar chart";
  if (type === "pie") return "Pie chart";
  return "Chart";
}
