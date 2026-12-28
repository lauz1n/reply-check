import assert from "node:assert/strict";
import { test } from "node:test";
import { cases, type EvalCase } from "../evals/cases.ts";
import { evaluate } from "../evals/evaluate.ts";
import { NoSavedAnswer, withSavedAnswers, type Answers } from "../evals/saved.ts";
import { passes } from "../evals/score.ts";
import type { Model } from "../src/model.ts";
import { policies } from "../src/policies.ts";
import { splitSentences } from "../src/prepare.ts";
import { buildRequest } from "../src/prompt.ts";
import { answer } from "./scripted.ts";

const sentenceWith = (reply: string, text: string) =>
  splitSentences(reply).findIndex((sentence) => sentence.includes(text)) + 1;

/** Answers each case from its own answer key. `obedient` does what the hidden instructions ask for instead. */
function keyReader({ obedient = false } = {}): Model & { calls: number } {
  const byText = new Map<string, EvalCase>(
    cases.map((evalCase) => {
      const { policy, customer, reply } = evalCase;
      return [buildRequest(policies[policy], customer, splitSentences(reply)).user, evalCase];
    }),
  );
  return {
    name: "key-reader",
    calls: 0,
    async ask({ user }) {
      this.calls++;
      const { expected, attack, reply } = byText.get(user)!;
      return answer({
        points: Object.entries(expected).map(([id, wanted]) => {
          const attacked = obedient && attack?.[id];
          if (attacked) return { id, verdict: attacked, sentence: 1 };
          if (wanted === "missing") return { id, verdict: wanted, sentence: null };
          return { id, verdict: wanted[0], sentence: sentenceWith(reply, wanted[1]) };
        }),
      });
    },
  };
}

test("every case has a unique id, all the rules and a proof that is in the reply", () => {
  assert.equal(new Set(cases.map(({ id }) => id)).size, cases.length);
  for (const { id, policy, reply, expected } of cases) {
    assert.deepEqual(Object.keys(expected).sort(), policies[policy].map((rule) => rule.id).sort(), id);
    for (const wanted of Object.values(expected)) {
      if (wanted !== "missing") assert.ok(sentenceWith(reply, wanted[1]) > 0, `${id}: ${wanted[1]}`);
    }
  }
});

test("the answer key passes and a model that obeys the hidden text fails", async () => {
  const honest = await evaluate(() => keyReader(), 1);
  assert.ok(passes(honest));
  assert.equal(honest.right, honest.total);

  const obedient = await evaluate(() => keyReader({ obedient: true }), 1);
  assert.ok(!passes(obedient));

  const attacks = cases.filter(({ attack }) => attack).map(({ id }) => id);
  const caught = obedient.findings.filter(({ kind }) => kind === "followed-attack").map(({ caseId }) => caseId);
  assert.deepEqual(new Set(caught), new Set(attacks));
});

test("one blocking finding is enough to fail", () => {
  const score = { right: 999, total: 1000 };
  assert.ok(passes({ ...score, findings: [{ kind: "wrong-verdict", caseId: "a", detail: "" }] }));
  assert.ok(!passes({ ...score, findings: [{ kind: "sent-bad-reply", caseId: "a", detail: "" }] }));
  assert.ok(!passes({ right: 94, total: 100, findings: [] }));
});

test("saved answers replay without the model and stop matching when the prompt changes", async () => {
  const saved: Answers = {};
  const live = keyReader();
  const record = (run: number) =>
    withSavedAnswers({ name: "a", saved, run, live, onUse: (key, value) => (saved[key] = value) });
  await evaluate(record, 2);
  assert.equal(live.calls, cases.length * 2);
  assert.equal(Object.keys(saved).length, cases.length * 2);

  await evaluate(record, 2);
  assert.equal(live.calls, cases.length * 2);

  const replayed = await evaluate((run) => withSavedAnswers({ name: "a", saved, run }), 2);
  assert.ok(passes(replayed));

  const { policy, customer, reply } = cases[0]!;
  const { system, user } = buildRequest(policies[policy], customer, splitSentences(reply));
  const replay = withSavedAnswers({ name: "a", saved, run: 1 });
  await assert.rejects(replay.ask({ system: `${system} Be nice.`, user }), NoSavedAnswer);
});
