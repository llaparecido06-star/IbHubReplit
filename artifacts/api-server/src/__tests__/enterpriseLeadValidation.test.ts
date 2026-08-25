import { describe, expect, it } from "vitest";
import { CreateEnterpriseLeadBody, EnterpriseLeadStatus, UpdateEnterpriseLeadBody } from "../lib/enterpriseLeads.js";

const validLead = {
  fullName: "Ana Vinhos",
  company: "Adega Exemplo",
  cnpj: "12.345.678/0001-90",
  email: "ana@example.com",
  phone: "+5511999999999",
  preferredContact: "whatsapp",
  seats: 12,
  interestMessage: "Queremos oferecer acesso à equipe comercial.",
};

describe("enterprise lead API validation", () => {
  it("accepts the required sales-interest fields and strips privileged fields", () => {
    const parsed = CreateEnterpriseLeadBody.parse({
      ...validLead,
      user_id: "another-user-id",
      status: "converted",
      internal_notes: "attempted override",
    });

    expect(parsed).toEqual(validLead);
    expect("user_id" in parsed).toBe(false);
    expect("status" in parsed).toBe(false);
  });

  it("rejects incomplete contacts and invalid seat counts", () => {
    expect(CreateEnterpriseLeadBody.safeParse({ ...validLead, cnpj: "123" }).success).toBe(false);
    expect(CreateEnterpriseLeadBody.safeParse({ ...validLead, seats: 0 }).success).toBe(false);
    expect(CreateEnterpriseLeadBody.safeParse({ ...validLead, interestMessage: "oi" }).success).toBe(false);
  });

  it("only permits the defined internal lifecycle statuses", () => {
    expect(EnterpriseLeadStatus.safeParse("qualified").success).toBe(true);
    expect(EnterpriseLeadStatus.safeParse("pending").success).toBe(false);
    expect(UpdateEnterpriseLeadBody.safeParse({}).success).toBe(false);
    expect(UpdateEnterpriseLeadBody.safeParse({ status: "converted" }).success).toBe(true);
  });
});