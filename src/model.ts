import type { Request } from "./prompt.ts";

export type Answer = {
  text: string;
  stop: string | null;
  inputTokens: number;
  outputTokens: number;
  ms: number;
};

export type Model = { name: string; ask(request: Request): Promise<Answer> };

export class ModelUnavailable extends Error {}

const dollarsPerMillionTokens: Record<string, { input: number; output: number }> = {
  "claude-opus-5-6": { input: 4, output: 20 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

export function costOf(model: string, { inputTokens, outputTokens }: Answer): number | null {
  const price = dollarsPerMillionTokens[model];
  return price ? (inputTokens * price.input + outputTokens * price.output) / 1_000_000 : null;
}
