import { test } from "node:test";
import assert from "node:assert/strict";
import { createTypeScriptLoader } from "./load-typescript.mjs";

const { buyerAppearance, simulationPost } = await createTypeScriptLoader()("../src/lib/simulation-network.ts");
const evaluation = (status, score = 80) => ({ status, output: { scores: Array(7).fill(score), comment: "A saved buyer response" } });

test("network reactions use the saved report's rounded thresholds and never invent missing scores", () => {
  assert.equal(buyerAppearance(evaluation("completed", 76)).reaction, "interest");
  assert.equal(buyerAppearance(evaluation("completed", 75)).reaction, "questions");
  assert.equal(buyerAppearance(evaluation("completed", 60)).reaction, "questions");
  assert.equal(buyerAppearance(evaluation("completed", 59)).reaction, "objections");
  assert.equal(buyerAppearance({ status: "completed", output: { scores: [75, 76, 76, 76, 76, 76, 76] } }).score, 76);
  for (const scores of [[], [90], Array(7).fill(NaN), Array(7).fill(101)]) {
    const result = buyerAppearance({ status: "completed", output: { scores } });
    assert.equal(result.reaction, null); assert.equal(result.score, null);
  }
  assert.equal(buyerAppearance({ status: "completed", output: null }).reaction, null);
});

test("queued, evaluating and failed buyers never inherit a stale result while retrying", () => {
  for (const [status, phase] of [["pending", "queued"], ["queued", "queued"], ["running", "evaluating"], ["failed", "failed"]]) {
    const result = buyerAppearance(evaluation(status));
    assert.equal(result.phase, phase); assert.equal(result.reaction, null); assert.equal(result.score, null);
  }
});

test("a resumed simulation displays its submitted post version instead of the current editor contents", () => {
  const current = { id: "post", latestVersionId: "22", headline: "New headline", body: "New caption", platform: "Instagram", versions: [{ id: "21", headline: "Original headline", body: "Original caption", platform: "Facebook" }] };
  assert.equal(simulationPost(22, [current]), current);
  const saved = simulationPost(21, [current]);
  assert.equal(saved.headline, "Original headline"); assert.equal(saved.body, "Original caption"); assert.equal(saved.platform, "Facebook");
  assert.equal(simulationPost(999, [current]), null);
  assert.equal(current.headline, "New headline");
});
