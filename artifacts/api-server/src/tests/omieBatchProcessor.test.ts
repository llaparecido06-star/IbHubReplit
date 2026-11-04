import { describe, it, expect, vi } from "vitest";
import { processOmieItem } from "../lib/omieBatchProcessor.js";
import { BatchError, type BatchItem } from "../lib/omieBatchModel.js";
import { batchFixture } from "./omieBatchFixtures.js";
const item = () => batchFixture().plan.items[0]!;
function harness() {
  let title = false, receipt = false, fee = false;
  const log: string[] = [], snapshots: BatchItem[] = [];
  const gateway = {
    findTitle: vi.fn(async () => title ? { id: 10, closed: receipt } : null),
    createTitle: vi.fn(async () => { log.push("title"); title = true; return 10; }),
    findReceipt: vi.fn(async () => receipt ? 20 : null),
    createReceipt: vi.fn(async () => { log.push("receipt"); receipt = true; return 20; }),
    findFee: vi.fn(async () => fee ? 30 : null),
    createFee: vi.fn(async () => { log.push("fee"); fee = true; return 30; }),
  };
  const save = vi.fn(async (i: BatchItem) => { snapshots.push(structuredClone(i)); log.push("checkpoint"); });
  return { gateway, save, log, snapshots, persisted: (s: string) => {
    if (s === "title") title = true; if (s === "receipt") receipt = true; if (s === "fee") fee = true;
  } };
}
describe("Recoverable historical processing, no real provider", () => {
  it("persists intent before each financial call and ends with three proven ids", async () => {
    const h = harness(), i = item(); await processOmieItem(i, h.gateway, h.save);
    expect(i.checkpoint).toMatchObject({ titleId: 10, receiptId: 20, feeId: 30, done: true });
    for (const stage of ["title", "receipt", "fee"]) expect(h.log[h.log.indexOf(stage) - 1]).toBe("checkpoint");
    await processOmieItem(i, h.gateway, h.save);
    expect(h.gateway.createTitle).toHaveBeenCalledTimes(1);
    expect(h.gateway.createReceipt).toHaveBeenCalledTimes(1);
    expect(h.gateway.createFee).toHaveBeenCalledTimes(1);
  });
  it.each(["title", "receipt", "fee"] as const)("recovers a lost %s response by consulting, without writing twice", async stage => {
    const h = harness(), i = item();
    const method = ({ title: "createTitle", receipt: "createReceipt", fee: "createFee" } as const)[stage];
    const original = h.gateway[method].getMockImplementation()!;
    h.gateway[method].mockImplementationOnce(async () => { await original(); throw new BatchError(`${stage}_outcome_unknown`); });
    await expect(processOmieItem(i, h.gateway, h.save)).rejects.toThrow();
    await processOmieItem(i, h.gateway, h.save);
    expect(i.checkpoint.done).toBe(true);
    expect(h.gateway[method]).toHaveBeenCalledTimes(1);
  });
  it.each(["title", "receipt", "fee"] as const)("does not repeat an uncertain %s which is still absent", async stage => {
    const h = harness(), i = item();
    const method = ({ title: "createTitle", receipt: "createReceipt", fee: "createFee" } as const)[stage];
    h.gateway[method].mockRejectedValueOnce(new BatchError("provider_result_not_confirmed"));
    await expect(processOmieItem(i, h.gateway, h.save)).rejects.toThrow();
    await expect(processOmieItem(i, h.gateway, h.save)).rejects.toThrow(`${stage}_outcome_unknown`);
    expect(h.gateway[method]).toHaveBeenCalledTimes(1);
  });
  it("revoked permission/fenced lease blocks writes, without a false attempted intent", async () => {
    const h = harness(), i = item();
    h.save.mockRejectedValueOnce(new BatchError("access_revoked"));
    await expect(processOmieItem(i, h.gateway, h.save)).rejects.toThrow("access_revoked");
    expect(h.gateway.createTitle).not.toHaveBeenCalled();
    expect(i.checkpoint.titleAttempted).toBeUndefined();
  });
  it("after a failed receipt checkpoint, reuses the title and verifies receipt before continuing", async () => {
    const h = harness(), i = item();
    h.save.mockImplementation(async v => {
      if (v.checkpoint.receiptId) throw new Error("PRIVATE DB DETAILS");
    });
    await expect(processOmieItem(i, h.gateway, h.save)).rejects.toThrow();
    h.save.mockResolvedValue();
    await processOmieItem(i, h.gateway, h.save);
    expect(h.gateway.createTitle).toHaveBeenCalledTimes(1);
    expect(h.gateway.createReceipt).toHaveBeenCalledTimes(1);
    expect(i.checkpoint.done).toBe(true);
  });
  it("never receives again against a closed title without a matching receipt", async () => {
    const h = harness(), i = item();
    h.gateway.findTitle.mockResolvedValue({ id: 10, closed: true });
    await expect(processOmieItem(i, h.gateway, h.save)).rejects.toThrow("closed_title_without_verified_receipt");
    expect(h.gateway.createReceipt).not.toHaveBeenCalled();
  });
  it("zero-fee captured payment records no invented expense", async () => {
    const h = harness(), i = item(); i.payment.feeCents = 0; i.payment.netCents = i.payment.amountCents;
    await processOmieItem(i, h.gateway, h.save);
    expect(h.gateway.createFee).not.toHaveBeenCalled(); expect(i.checkpoint.done).toBe(true);
  });
});
