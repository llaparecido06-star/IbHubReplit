import { BatchError, type BatchItem } from "./omieBatchModel.js";
import type { FinanceGateway } from "./omieFinanceGateway.js";

export async function processOmieItem(item: BatchItem, gateway: FinanceGateway,
  save: (item: BatchItem) => Promise<void>): Promise<void> {
  const c = item.checkpoint;
  if (c.done) return;
  delete c.errorCode;
  // Detect ambiguous manual expenses BEFORE producing even the gross receipt.
  const provenFee = item.payment.feeCents! > 0 ? await gateway.findFee(item) : null;
  const title = await gateway.findTitle(item);
  if (title) c.titleId = title.id;
  else {
    if (item.action === "link") throw new BatchError("linked_title_missing");
    if (c.titleAttempted || c.titleId) throw new BatchError("title_outcome_unknown");
    c.titleAttempted = true;
    try { await save(item); } // Durable intent + fresh permission/lease check BEFORE every write.
    catch (e) { delete c.titleAttempted; throw e; } // No provider call was made.
    c.titleId = await gateway.createTitle(item);
  }
  await save(item);
  const receipt = await gateway.findReceipt(title ?? { id: c.titleId!, closed: false }, item);
  if (receipt) c.receiptId = receipt;
  else {
    if (title?.closed) throw new BatchError("closed_title_without_verified_receipt");
    if (c.receiptAttempted || c.receiptId) throw new BatchError("receipt_outcome_unknown");
    c.receiptAttempted = true;
    try { await save(item); } catch (e) { delete c.receiptAttempted; throw e; }
    c.receiptId = await gateway.createReceipt(c.titleId!, item);
  }
  await save(item);
  if (item.payment.feeCents! > 0) {
    if (provenFee) c.feeId = provenFee;
    else {
      if (c.feeAttempted || c.feeId) throw new BatchError("fee_outcome_unknown");
      c.feeAttempted = true;
      try { await save(item); } catch (e) { delete c.feeAttempted; throw e; }
      c.feeId = await gateway.createFee(item);
    }
  }
  c.done = true;
  await save(item);
}
