import type { Draft } from "./demo-data";
export function analysisIds(draft: Draft) {
  const selection = draft.analysisSelection;
  return selection?.productId === draft.productId
    ? { image_analysis_ids: selection.imageIds, market_analysis_ids: selection.marketIds }
    : { image_analysis_ids: [], market_analysis_ids: [] };
}
export function simulationMode(count: number): "quick" | "standard" | "deep" | "extended" | "custom" {
  return count === 5 ? "quick" : count === 10 ? "standard" : count === 20 ? "deep" : count === 30 ? "extended" : "custom";
}
export function validAnalysisIds(value: unknown, maximum: number): value is number[] {
  return Array.isArray(value) && value.length <= maximum && new Set(value).size === value.length && value.every((id) => Number.isSafeInteger(id) && id > 0);
}
