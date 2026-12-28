import { createHash } from "node:crypto";
import { settings } from "../src/claude.ts";
import type { Answer, Model } from "../src/model.ts";
import { answerJsonSchema, type Request } from "../src/prompt.ts";

export type Answers = Record<string, Answer>;

export class NoSavedAnswer extends Error {}

const fingerprint = (model: string, request: Request) =>
  createHash("sha256")
    .update(JSON.stringify({ model, settings, answerJsonSchema, ...request }))
    .digest("hex")
    .slice(0, 16);

/**
 * Real answers are saved under a fingerprint of everything that was sent. Change the prompt, the rules or a case and
 * the old answers no longer match, so the eval can't pass on answers to a question that isn't asked anymore.
 */
export function withSavedAnswers({
  name,
  saved,
  run,
  live,
  onUse = () => {},
}: {
  name: string;
  saved: Answers;
  run: number;
  live?: Model;
  onUse?: (key: string, answer: Answer) => void;
}): Model {
  const timesAsked = new Map<string, number>();

  return {
    name,
    async ask(request) {
      const print = fingerprint(name, request);
      const attempt = (timesAsked.get(print) ?? 0) + 1;
      timesAsked.set(print, attempt);

      const key = `${print}-${run}-${attempt}`;
      const answer = saved[key] ?? (await live?.ask(request));
      if (!answer) throw new NoSavedAnswer(`${name} has no saved answer for this prompt.`);
      onUse(key, answer);
      return answer;
    },
  };
}
