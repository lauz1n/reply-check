import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { claude, defaultModel } from "../src/claude.ts";
import { costOf, type Answer } from "../src/model.ts";
import { evaluate } from "./evaluate.ts";
import { NoSavedAnswer, withSavedAnswers, type Answers } from "./saved.ts";
import { isBlocking, passes, type Score } from "./score.ts";

type Recording = { model: string; savedOn: string; runs: number; answers: Answers };

const { values: options } = parseArgs({
  options: {
    live: { type: "boolean", default: false },
    model: { type: "string", multiple: true },
    runs: { type: "string", default: "3" },
  },
});

const folder = new URL("./saved/", import.meta.url);
const fileOf = (model: string) => new URL(`${model}.json`, folder);
const columns = [20, 14, 10, 8, 8];

const row = (...cells: string[]) => cells.map((cell, index) => cell.padEnd(columns[index] ?? 0)).join("");

function read(model: string): Recording | null {
  return existsSync(fileOf(model)) ? JSON.parse(readFileSync(fileOf(model), "utf8")) : null;
}

function save(model: string, runs: number, answers: Answers) {
  if (Object.keys(answers).length === 0) return;
  const sorted = Object.fromEntries(Object.entries(answers).toSorted(([a], [b]) => a.localeCompare(b)));
  const recording: Recording = { model, savedOn: new Date().toISOString().slice(0, 10), runs, answers: sorted };
  mkdirSync(folder, { recursive: true });
  writeFileSync(fileOf(model), `${JSON.stringify(recording, null, 2)}\n`);
}

/** A live run pays only for the answers that aren't saved yet, and keeps what it paid for even if it stops halfway. */
async function run(model: string): Promise<{ score: Score; answers: Answers }> {
  const recording = read(model);
  const saved = recording?.answers ?? {};
  const live = options.live ? claude(model) : undefined;
  const runs = options.live ? Number(options.runs) : (recording?.runs ?? 1);
  const answers: Answers = {};

  try {
    const score = await evaluate(
      (run) => withSavedAnswers({ name: model, saved, run, live, onUse: (key, answer) => (answers[key] = answer) }),
      runs,
    );
    if (options.live) save(model, runs, answers);
    return { score, answers };
  } catch (error) {
    if (options.live) save(model, runs, { ...saved, ...answers });
    throw error;
  }
}

function print(model: string, score: Score, answers: Answer[]) {
  const dollars = answers.reduce((sum, answer) => sum + (costOf(model, answer) ?? 0), 0);
  const times = answers.map(({ ms }) => ms).toSorted((a, b) => a - b);
  const typicalSeconds = (times[Math.floor(times.length / 2)] ?? 0) / 1000;

  console.log(
    row(
      model,
      `${score.right} of ${score.total}`,
      String(score.findings.filter(isBlocking).length),
      `$${dollars.toFixed(2)}`,
      `${typicalSeconds.toFixed(1)}s`,
      passes(score) ? "passed" : "FAILED",
    ),
  );
  for (const { kind, caseId, detail } of score.findings) console.log(`  ${kind}  ${caseId}: ${detail}`);
}

const savedModels = existsSync(folder) ? readdirSync(folder).map((file) => file.replace(".json", "")) : [];
const models = options.model ?? (options.live ? [defaultModel] : savedModels);
const passed = new Set<string>();

console.log(row("model", "points right", "blocking", "cost", "time", "result"));

for (const model of models) {
  try {
    const { score, answers } = await run(model);
    print(model, score, Object.values(answers));
    if (passes(score)) passed.add(model);
  } catch (error) {
    const isStale = error instanceof NoSavedAnswer;
    console.log(row(model, isStale ? "The prompt, the rules or a case changed since its last live run." : String(error)));
    process.exitCode = 1;
  }
}

const required = options.model ?? [defaultModel];
const failed = required.filter((model) => !passed.has(model));
if (failed.length > 0) {
  console.log(`\nNot passed: ${failed.join(", ")}`);
  process.exitCode = 1;
}
