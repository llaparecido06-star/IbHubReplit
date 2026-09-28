import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { auditMarketAiPaidTurn } from "../lib/marketAiPaidTurnAudit.js";

const answer = "Resposta repetida";
const hash = createHash("sha256").update(answer).digest("hex");
const turn = {
  turn_id: "turn-1", session_id: "session-1", answer_content: answer,
  receipt: { answer_hash: hash, question: "Pergunta", user_message_id: "u1",
    assistant_message_id: "a1", usage_log_id: "l1" },
  user_message_id: "u1", assistant_message_id: "a1", usage_log_id: "l1",
};
const messages = [
  { id: "u1", role: "user", content: "Pergunta", paid_turn_id: "turn-1" },
  { id: "a1", role: "assistant", content: answer, paid_turn_id: "turn-1" },
  { id: "a2", role: "assistant", content: answer, paid_turn_id: null },
];
const usage = [{ id: "l1", session_id: "session-1", paid_turn_id: "turn-1", credits_used: 1 }];

describe("paid-turn reconciliation", () => {
  it("verifies explicit IDs even when answer text appears twice", () => {
    expect(auditMarketAiPaidTurn(turn, messages, usage).status).toBe("verified");
  });
  it("never infers a paid bubble from duplicate legacy text", () => {
    const legacy = { ...turn, user_message_id: null, assistant_message_id: null,
      usage_log_id: null, receipt: { answer_hash: hash, question: "Pergunta" } };
    expect(auditMarketAiPaidTurn(legacy, messages, usage).status).toBe("legacy_ambiguous_answer");
  });
  it("separates missing legacy debit and answer from verified charges", () => {
    const legacy = { ...turn, answer_content: null, user_message_id: null,
      assistant_message_id: null, usage_log_id: null };
    expect(auditMarketAiPaidTurn(legacy, messages, []).status).toBe("legacy_missing_evidence");
  });
  it("flags inconsistent ID chains instead of claiming verification", () => {
    expect(auditMarketAiPaidTurn(turn, messages.map(m => m.id === "a1" ? { ...m, paid_turn_id: null } : m), usage).status)
      .toBe("integrity_error");
  });
});