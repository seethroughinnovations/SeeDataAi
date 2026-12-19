export const fieldTypes = ["text", "textarea", "number", "email", "select", "radio", "checkbox", "rating", "date", "datetime", "date_range", "phone", "location", "geolocation", "image", "images"] as const;
export type FieldType = typeof fieldTypes[number];
export type ConditionOperator = "equals" | "not_equals" | "contains" | "greater_than" | "less_than" | "greater_than_or_equal" | "less_than_or_equal" | "is_empty" | "is_answered";
export interface Condition { fieldId: string; operator: ConditionOperator; value?: string; valueType?: "date" }
export type Answer = string | number | string[];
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
