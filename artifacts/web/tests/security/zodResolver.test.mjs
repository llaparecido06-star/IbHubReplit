import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

const options = { fields: {}, shouldUseNativeValidation: false };
const schema = z.object({
  contact: z.object({ email: z.string().email() }),
  amount: z.number().int().positive(),
});

test("form resolver returns Zod 4 nested field errors instead of throwing", async () => {
  const result = await zodResolver(schema)(
    { contact: { email: "invalid" }, amount: 0 }, {}, options,
  );
  assert.deepEqual(result.values, {});
  assert.equal(typeof result.errors.contact.email.message, "string");
  assert.equal(typeof result.errors.amount.message, "string");
});

test("form resolver preserves valid data and clears field errors", async () => {
  const values = { contact: { email: "fixture+test@example.com" }, amount: 3 };
  const result = await zodResolver(schema)(values, {}, options);
  assert.deepEqual(result.values, values);
  assert.deepEqual(result.errors, {});
});
