import { existsSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { ModelUnavailable, type Model } from "./model.ts";
import { answerJsonSchema } from "./prompt.ts";

export const defaultModel = "claude-haiku-5-5";

export const settings = { max_tokens: 8000, effort: "medium" } as const;

const isOutage = (error: unknown) =>
  error instanceof Anthropic.APIConnectionError ||
  error instanceof Anthropic.RateLimitError ||
  error instanceof Anthropic.InternalServerError;

/** Only an outage holds the reply. A bad key or a bad request is a mistake in the setup, so it still throws. */
export function claude(name: string = defaultModel): Model {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const client = new Anthropic();

  return {
    name,
    async ask({ system, user }) {
      const startedAt = performance.now();
      const message = await client.messages
        .create({
          model: name,
          max_tokens: settings.max_tokens,
          system,
          messages: [{ role: "user", content: user }],
          output_config: {
            effort: settings.effort,
            format: { type: "json_schema", schema: answerJsonSchema },
          },
        })
        .catch((error: unknown) => {
          throw isOutage(error) ? new ModelUnavailable("The model did not answer.", { cause: error }) : error;
        });

      return {
        text: message.content.findLast((block) => block.type === "text")?.text ?? "",
        stop: message.stop_reason,
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        ms: Math.round(performance.now() - startedAt),
      };
    },
  };
}
