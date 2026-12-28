import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import { check } from "./check.ts";
import { claude } from "./claude.ts";
import { policies, type PolicyName } from "./policies.ts";
import { print } from "./print.ts";

const inputSchema = z.object({
  policy: z.enum(Object.keys(policies) as [PolicyName, ...PolicyName[]]),
  customer: z.string(),
  reply: z.string(),
});

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { model: { type: "string" } },
});
const [file] = positionals;

async function run(path: string) {
  const input = inputSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  mkdirSync("logs", { recursive: true });
  const result = await check(input, claude(values.model), (call) =>
    appendFileSync("logs/calls.jsonl", `${JSON.stringify(call)}\n`),
  );
  console.log(print(result));
}

try {
  if (!file) throw new Error("Usage: npm run check -- examples/return.json [--model claude-opus-5-6]");
  await run(file);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
