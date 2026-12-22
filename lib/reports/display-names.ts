const ACRONYMS: Record<string, string> = {
  id: "ID",
  bmi: "BMI",
  ses: "SES",
  nps: "NPS",
  csat: "CSAT",
  sd: "SD",
  ci: "CI",
  api: "API",
  sso: "SSO",
  gps: "GPS",
  uuid: "UUID",
};

const UNITS: Record<string, string> = {
  cm: "cm",
  kg: "kg",
  mm: "mm",
  km: "km",
  pct: "%",
  percent: "%",
};

function titleWord(word: string) {
  const lower = word.toLowerCase();
  if (ACRONYMS[lower]) return ACRONYMS[lower];
  if (/^\d+$/.test(word)) return word;
  // Keep names that already mix lower and upper case, such as SeeThru.
  if (/[a-z]/.test(word) && /[A-Z]/.test(word.slice(1))) return word;
  if (/^[A-Z0-9]+$/.test(word) && word.length > 1 && /[A-Z]/.test(word)) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** Turns an identifier such as Post_Score or Height_cm into a readable title-case name. */
export function readableName(token: string) {
  const parts = token.split(/_+/).filter(Boolean);
  if (!parts.length) return token.replace(/_/g, " ");
  const words = parts.map(titleWord);
  const last = parts[parts.length - 1].toLowerCase();
  if (parts.length > 1 && UNITS[last]) {
    const unit = UNITS[last];
    const head = words.slice(0, -1).join(" ");
    return unit === "%" ? `${head} (%)` : `${head} (${unit})`;
  }
  return words.join(" ");
}

/**
 * Replaces underscore-separated names in report text with readable title-case names.
 * Text without underscores is returned unchanged.
 */
export function readableText(text: string) {
  if (!text) return text;
  const named = text.includes("_")
    ? text.replace(/(?<![\p{L}\p{N}_])_?[\p{L}\p{N}]+(?:_+[\p{L}\p{N}]+)+_?(?![\p{L}\p{N}_])/gu, token => readableName(token))
    : text;
  return named
    .replace(/: statistical report\b/g, ": Statistical Report")
    .replace(/(?<![\d-])(-?\d+(?:\.\d+)?%?) to (-?\d+(?:\.\d+)?%?)(?![\d-])/g, "$1–$2")
    .replace(/([<>≤≥]) (?=\d)/g, "$1\u00a0")
    .replace(/(\d) \((?=\d)/g, "$1\u00a0(");
}

const SKIP_KEYS = new Set(["id", "key", "type", "formId", "variables", "outcomeKeys", "compareWithKeys", "plan", "brief", "evidence", "narrativeSource", "source"]);

/** Applies readable names to every displayed string in a General report, leaving identifiers and analysis keys unchanged. */
export function withReadableNames<T>(value: T, key = ""): T {
  if (typeof value === "string") return (SKIP_KEYS.has(key) ? value : readableText(value)) as T;
  if (Array.isArray(value)) return value.map(item => withReadableNames(item, key)) as T;
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [childKey, child] of Object.entries(value as Record<string, unknown>)) {
      result[childKey] = SKIP_KEYS.has(childKey) ? child : withReadableNames(child, childKey);
    }
    return result as T;
  }
  return value;
}
