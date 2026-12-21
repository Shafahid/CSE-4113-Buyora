import type { ApiSchemas } from "./api-schema";
import type { Post } from "./demo-data";

export type BuyerEvaluation = ApiSchemas["EvaluationProgress"];
export type BuyerPhase = "queued" | "evaluating" | "completed" | "failed";
export type BuyerReaction = "interest" | "questions" | "objections";

// Match the saved report's rounded mean and its 76/60 sentiment thresholds.
// Pending/retried evaluations must never display an earlier verdict as a result.
export function buyerAppearance(evaluation: BuyerEvaluation): {
  phase: BuyerPhase; reaction: BuyerReaction | null; label: string; score: number | null;
} {
  if (evaluation.status === "running") return { phase: "evaluating", reaction: null, label: "Evaluating", score: null };
  if (evaluation.status === "failed") return { phase: "failed", reaction: null, label: "Needs retry", score: null };
  if (evaluation.status !== "completed") return { phase: "queued", reaction: null, label: "Queued", score: null };
  const scores = evaluation.output?.scores;
  if (!scores || scores.length !== 7 || scores.some((value) => !Number.isFinite(value) || value < 0 || value > 100)) {
    return { phase: "completed", reaction: null, label: "Completed", score: null };
  }
  const score = Math.floor(scores.reduce((sum, value) => sum + value, 0) / scores.length + 0.5);
  return score >= 76 ? { phase: "completed", reaction: "interest", label: "Interested", score }
    : score >= 60 ? { phase: "completed", reaction: "questions", label: "Has questions", score }
      : { phase: "completed", reaction: "objections", label: "Has objections", score };
}

export function buyerPosition(index: number, total: number): [number, number, number] {
  const radius = 7;
  const y = 1 - 2 * (index + 0.5) / Math.max(total, 1);
  const latitudeRadius = Math.sqrt(1 - y * y);
  const angle = index * Math.PI * (3 - Math.sqrt(5));
  return [radius * latitudeRadius * Math.cos(angle), radius * y, radius * latitudeRadius * Math.sin(angle)];
}

// Resolve the submitted version, including historical runs, rather than showing
// whichever draft or latest post happens to be open in the workspace now.
export function simulationPost(versionId: number, posts: Post[]): Post | null {
  for (const post of posts) {
    if (post.latestVersionId === String(versionId)) return post;
    const version = post.versions.find((item) => item.id === String(versionId));
    if (version) return {
      ...post, headline: version.headline ?? "Saved product post", body: version.body,
      platform: version.platform ?? "", latestVersionId: version.id,
    };
  }
  return null;
}
