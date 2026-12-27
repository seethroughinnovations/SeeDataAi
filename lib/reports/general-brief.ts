import type { GeneralBrief, GeneralComparison } from "@/lib/types";

function cleanComparison(item: GeneralComparison | undefined): GeneralComparison | null {
  const outcomeKey = String(item?.outcomeKey || "").trim();
  const compareWithKeys = [...new Set((item?.compareWithKeys || []).map(key => String(key || "").trim()).filter(key => key && key !== outcomeKey))];
  return outcomeKey && compareWithKeys.length ? { outcomeKey, compareWithKeys } : null;
}

/** Comparisons saved on the brief, falling back to the original single outcome. */
export function briefComparisons(brief: GeneralBrief | undefined): GeneralComparison[] {
  if (brief?.comparisons?.length) {
    return brief.comparisons.flatMap(item => {
      const comparison = cleanComparison(item);
      return comparison ? [comparison] : [];
    });
  }
  const comparison = cleanComparison({
    outcomeKey: brief?.outcomeKeys?.[0] || "",
    compareWithKeys: brief?.compareWithKeys || [],
  });
  return comparison ? [comparison] : [];
}

export function flattenBriefComparisons(comparisons: GeneralComparison[]) {
  const cleaned = comparisons.flatMap(item => {
    const comparison = cleanComparison(item);
    return comparison ? [comparison] : [];
  });
  return {
    outcomeKeys: [...new Set(cleaned.map(item => item.outcomeKey))],
    compareWithKeys: [...new Set(cleaned.flatMap(item => item.compareWithKeys))],
    comparisons: cleaned,
  };
}

export function comparisonKeys(brief: GeneralBrief | undefined) {
  return [...new Set(briefComparisons(brief).flatMap(item => [item.outcomeKey, ...item.compareWithKeys]))];
}
