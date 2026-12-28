import type { Result } from "./check.ts";

const headlines = {
  send: "SEND. Every rule is covered.",
  hold: "HOLD. A person needs to fix it first.",
  unchecked: "NOT CHECKED. A person needs to read it.",
};

export function print(result: Result): string {
  const lines = [headlines[result.status]];
  if (result.status === "unchecked") return [...lines, `  ${result.reason}`].join("\n");

  for (const { verdict, rule, proof, unproven } of result.points) {
    lines.push("", `  ${verdict.padEnd(8)} ${rule}`);
    if (proof) lines.push(`           "${proof}"`);
    if (unproven) lines.push("           The model gave a verdict but no sentence, so it doesn't count.");
  }
  return lines.join("\n");
}
