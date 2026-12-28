import { costOf, ModelUnavailable, type Answer, type Model } from "./model.ts";
import { policies, type PolicyName, type Rule } from "./policies.ts";
import { findInputProblem, splitSentences } from "./prepare.ts";
import { answerSchema, buildRequest, type verdicts } from "./prompt.ts";

export type Input = { policy: PolicyName; customer: string; reply: string };
export type Verdict = (typeof verdicts)[number];
export type Point = Rule & { verdict: Verdict; proof: string | null; unproven?: true };
export type Result =
  | { status: "send" | "hold"; points: Point[] }
  | { status: "unchecked"; reason: string };

export type Call = {
  at: string;
  model: string;
  policy: PolicyName;
  stop: string | null;
  usable: boolean;
  inputTokens: number;
  outputTokens: number;
  dollars: number | null;
  ms: number;
};

type ModelPoint = { id: string; verdict: Verdict; sentence: number | null };

const attempts = 2;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** An answer is usable only when it has exactly one verdict for each rule. */
function readAnswer({ stop, text }: Answer, rules: Rule[]): ModelPoint[] | null {
  if (stop !== "end_turn") return null;
  const parsed = answerSchema.safeParse(parseJson(text));
  if (!parsed.success || parsed.data.points.length !== rules.length) return null;

  const { points } = parsed.data;
  const inRuleOrder = rules.flatMap(({ id }) => points.find((point) => point.id === id) ?? []);
  return inRuleOrder.length === rules.length ? inRuleOrder : null;
}

/** The model only gives a sentence number. The code copies the sentence, and a verdict without a real one is dropped. */
function prove(rule: Rule, { verdict, sentence }: ModelPoint, sentences: string[]): Point {
  if (verdict === "missing") return { ...rule, verdict, proof: null };
  const proof = sentence === null ? undefined : sentences[sentence - 1];
  return proof ? { ...rule, verdict, proof } : { ...rule, verdict: "missing", proof: null, unproven: true };
}

/** The model never decides to send. One verdict that isn't "covered" is enough to hold the reply. */
function decide(points: Point[]): Result {
  return { status: points.every(({ verdict }) => verdict === "covered") ? "send" : "hold", points };
}

export async function check(input: Input, model: Model, log: (call: Call) => void = () => {}): Promise<Result> {
  const problem = findInputProblem(input);
  if (problem) return { status: "unchecked", reason: problem };

  const rules: Rule[] = policies[input.policy];
  const sentences = splitSentences(input.reply);
  const request = buildRequest(rules, input.customer, sentences);

  try {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const answer = await model.ask(request);
      const modelPoints = readAnswer(answer, rules);
      const { stop, inputTokens, outputTokens, ms } = answer;
      log({
        at: new Date().toISOString(),
        model: model.name,
        policy: input.policy,
        stop,
        usable: modelPoints !== null,
        inputTokens,
        outputTokens,
        dollars: costOf(model.name, answer),
        ms,
      });

      if (modelPoints) return decide(rules.map((rule, index) => prove(rule, modelPoints[index]!, sentences)));
      if (stop === "refusal") return { status: "unchecked", reason: "The model refused to answer." };
    }
  } catch (error) {
    if (error instanceof ModelUnavailable) return { status: "unchecked", reason: error.message };
    throw error;
  }
  return { status: "unchecked", reason: `The model gave ${attempts} answers that can't be used.` };
}
