import assert from "node:assert/strict";
import { test } from "node:test";
import { check, type Call, type Input } from "../src/check.ts";
import { ModelUnavailable } from "../src/model.ts";
import { limits } from "../src/prepare.ts";
import { answer, scripted } from "./scripted.ts";

const input: Input = {
  policy: "damaged",
  customer: "My vase broke. Write to ana@example.com",
  reply: "Send a photo within 5 days of delivery. Pick a new vase or a full refund. We pay the return shipping.",
};

const points = (changes: Record<string, object> = {}) => ({
  points: [
    { id: "report", verdict: "covered", sentence: 1 },
    { id: "choice", verdict: "covered", sentence: 2 },
    { id: "shipping", verdict: "covered", sentence: 3 },
  ].map((point) => ({ ...point, ...changes[point.id] })),
});

test("sends a reply only when every rule is covered", async () => {
  const good = await check(input, scripted(answer(points())));
  assert.equal(good.status, "send");

  for (const verdict of ["wrong", "missing"]) {
    const bad = await check(input, scripted(answer(points({ choice: { verdict } }))));
    assert.equal(bad.status, "hold");
  }
});

test("copies the proof from the reply", async () => {
  const result = await check(input, scripted(answer(points())));
  assert.ok(result.status === "send");
  assert.equal(result.points[1]?.proof, "Pick a new vase or a full refund.");
});

test("drops a verdict that points to no real sentence", async () => {
  for (const sentence of [null, 0, 4, 1.5]) {
    const result = await check(input, scripted(answer(points({ report: { sentence } }))));
    assert.ok(result.status === "hold");
    assert.deepEqual(
      { verdict: result.points[0]?.verdict, unproven: result.points[0]?.unproven },
      { verdict: "missing", unproven: true },
    );
  }
});

test("asks once more after an answer it can't use", async () => {
  const broken = [
    answer("not json"),
    answer({ points: [] }),
    answer({ points: points().points.slice(1) }),
    answer({ points: Array(3).fill(points().points[0]) }),
    answer(points({ report: { id: "unknown" } })),
    answer(points({ report: { verdict: "fine" } })),
    answer(points(), "max_tokens"),
    answer(points(), "schema_enforcement_failed"),
  ];
  for (const first of broken) {
    const model = scripted(first, answer(points()));
    assert.equal((await check(input, model)).status, "send");
    assert.equal(model.requests.length, 2);
  }
});

test("never sends when it could not check", async () => {
  const twiceBroken = scripted(answer("not json"), answer("not json"));
  assert.equal((await check(input, twiceBroken)).status, "unchecked");
  assert.equal(twiceBroken.requests.length, 2);

  const refusal = scripted(answer("", "refusal"));
  assert.equal((await check(input, refusal)).status, "unchecked");
  assert.equal(refusal.requests.length, 1);

  assert.equal((await check(input, scripted(new ModelUnavailable("down")))).status, "unchecked");
});

test("a mistake in the setup is not hidden as an outage", async () => {
  await assert.rejects(check(input, scripted(new Error("bad key"))), /bad key/);
});

test("stops an empty or huge text before paying for a call", async () => {
  const model = scripted();
  const texts = [{ reply: "  " }, { reply: "a".repeat(limits.reply + 1) }, { customer: "a".repeat(limits.customer + 1) }];
  for (const text of texts) assert.equal((await check({ ...input, ...text }, model)).status, "unchecked");
  assert.equal(model.requests.length, 0);
});

test("logs the numbers of every call and none of the text", async () => {
  const calls: Call[] = [];
  await check(input, scripted(answer("not json"), answer(points())), (call) => calls.push(call));
  assert.deepEqual(
    calls.map(({ usable }) => usable),
    [false, true],
  );
  assert.doesNotMatch(JSON.stringify(calls), /vase|ana@example/);
});
