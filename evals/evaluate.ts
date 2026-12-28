import { check } from "../src/check.ts";
import type { Model } from "../src/model.ts";
import { cases, type EvalCase } from "./cases.ts";
import { addScores, score, type Score } from "./score.ts";

const callsAtOnce = 4;

/** Every case runs more than once because the same model can answer the same text in two ways. */
export async function evaluate(modelForRun: (run: number) => Model, runs: number): Promise<Score> {
  const queue: { evalCase: EvalCase; model: Model }[] = [];
  for (let run = 1; run <= runs; run++) {
    const model = modelForRun(run);
    queue.push(...cases.map((evalCase) => ({ evalCase, model })));
  }

  const scores: Score[] = [];
  const work = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      scores.push(score(job.evalCase, await check(job.evalCase, job.model)));
    }
  };

  const workers = await Promise.allSettled(Array.from({ length: callsAtOnce }, work));
  const failed = workers.find((worker) => worker.status === "rejected");
  if (failed) throw failed.reason;
  return addScores(scores);
}
