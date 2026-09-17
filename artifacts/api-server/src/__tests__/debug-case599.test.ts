import { describe, it } from "vitest";
import { writeFileSync } from "node:fs";
import { getSupportedIntentDimensions } from "../lib/marketAiIntent.js";

describe("debug", () => {
  it("dims", () => {
    const supported = getSupportedIntentDimensions("market_brasil_retail");
    writeFileSync("/tmp/debug-case599-out.json", JSON.stringify({ supported }, null, 2));
  });
});
