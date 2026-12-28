import type { Answer, Model } from "../src/model.ts";
import type { Request } from "../src/prompt.ts";

export const answer = (body: unknown, stop = "end_turn"): Answer => ({
  text: typeof body === "string" ? body : JSON.stringify(body),
  stop,
  inputTokens: 100,
  outputTokens: 20,
  ms: 5,
});

/** Plays the given answers in order, so the guardrails are tested without a key and without cost. */
export function scripted(...answers: (Answer | Error)[]): Model & { requests: Request[] } {
  const requests: Request[] = [];
  return {
    name: "scripted",
    requests,
    async ask(request) {
      requests.push(request);
      const next = answers[requests.length - 1];
      if (!next) throw new Error("The script has no more answers.");
      if (next instanceof Error) throw next;
      return next;
    },
  };
}
