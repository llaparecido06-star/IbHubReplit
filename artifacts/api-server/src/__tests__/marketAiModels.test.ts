import { describe, expect, it } from "vitest";
import { MARKET_AI_OPENAI_MODEL } from "../lib/marketAiModels.js";
import { interpretMarketQueryWithCompletion } from "../lib/marketAiTools.js";

describe("Market AI OpenAI model configuration", () => {
  it("uses the supported cost-efficient model with current completion parameters", async () => {
    const requests: Array<Record<string, unknown>> = [];

    await interpretMarketQueryWithCompletion(
      async request => {
        requests.push(request as unknown as Record<string, unknown>);
        return {
          choices: [{
            message: {
              tool_calls: [{ function: { arguments: JSON.stringify({ action: "ranking" }) } }],
            } as any,
          }],
        } as any;
      },
      "Top 10 produtores",
      [],
      "market_brasil_imports",
      "pt",
    );

    expect(MARKET_AI_OPENAI_MODEL).toBe("gpt-6-luna");
    expect(requests[0]).toMatchObject({
      model: MARKET_AI_OPENAI_MODEL,
      max_completion_tokens: 900,
    });
    expect(requests[0]).not.toHaveProperty("max_tokens");
    expect(requests[0]).not.toHaveProperty("temperature");
  });
});
