import { describe, expect, it, vi } from "vitest";
import { contactsCsv, crmExportFiltersSchema, csvCell, loadCrmExportContacts, type CrmExportContact } from "../lib/adminCrmExport.js";

const contact = (id = "fixture-id"): CrmExportContact => ({
  id, full_name: 'Pessoa "Teste"; exemplo', username: "teste",
  email: "test@example.invalid", created_at: "2026-10-02T13:00:00Z",
  phone: "+5500000000000", areas_of_expertise: ["Sommelier", "Importação"],
  plan: "Executivo", plan_id: "business", company: "Empresa exemplo",
  position: "Direção", country: "BR", lang: "pt",
  is_admin: false, is_banned: false, is_shadowbanned: false,
  courtesy_until: null,
});

describe("CRM contact CSV export", () => {
  it("includes the requested fields, preferences, optional contact data and readable plan", () => {
    const csv = contactsCsv([contact()]);
    expect(csv).toContain('"Nome";"E-mail";"Data de cadastro (Brasília)"');
    expect(csv).toContain('"Preferências / áreas de atuação";"Telefone";"Plano"');
    expect(csv).toContain('"Sommelier | Importação"');
    expect(csv).toContain('"Executivo"');
    expect(csv).toContain('"Empresa exemplo"');
    expect(csv).toContain("02/10/2026, 10:00:00");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Pessoa ""Teste""; exemplo"');
  });

  it("allows missing phone and preferences and produces a valid header for zero matches", () => {
    const csv = contactsCsv([{ ...contact(), phone: null, areas_of_expertise: null }]);
    expect(csv).not.toContain("null");
    expect(csv).not.toContain("undefined");
    expect(contactsCsv([]).split("\r\n")).toHaveLength(2);
  });

  it.each(["=HYPERLINK(\"bad\")", "+1+1", "-1+1", "@SUM(1)", "  =1+1", "\t123"])(
    "neutralizes spreadsheet formulas and preserves text: %s", value => {
      expect(csvCell(value)).toBe(`"'${value.replace(/"/g, '""')}"`);
    },
  );

  it("preserves quoted multiline and separator-containing fields", () => {
    expect(csvCell('A;"B"\nC')).toBe('"A;""B""\nC"');
  });

  it("rejects unrecognized filters rather than silently exporting everyone", () => {
    expect(crmExportFiltersSchema.safeParse({ status: "unknown" }).success).toBe(false);
    expect(crmExportFiltersSchema.safeParse({ period: "300" }).success).toBe(false);
    expect(crmExportFiltersSchema.safeParse({ limit: "200" }).success).toBe(false);
    expect(crmExportFiltersSchema.parse({ search: "  pessoa  " }).search).toBe("pessoa");
  });

  it("exports beyond the display limit using a stable cursor and all active filters", async () => {
    const first = Array.from({ length: 500 }, (_, i) => contact(`fixture-${i}`));
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: first, error: null })
      .mockResolvedValueOnce({ data: [contact("fixture-last")], error: null });
    const filters = crmExportFiltersSchema.parse({
      search: "test@", plan: "business", account: "regular", status: "active", period: "30",
    });
    const result = await loadCrmExportContacts(rpc, filters);
    expect(result).toHaveLength(501);
    expect(rpc.mock.calls[0][0]).toMatchObject({
      p_search: "test@", p_plan: "business", p_account: "regular",
      p_status: "active", p_period_days: 30, p_limit: 500,
      p_cursor_id: null, p_cursor_created_at: null,
    });
    expect(rpc.mock.calls[1][0]).toMatchObject({
      p_cursor_id: "fixture-499", p_cursor_created_at: first[499].created_at,
    });
  });

  it("fails rather than generating a partial export when a later page fails", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: Array.from({ length: 500 }, (_, i) => contact(`fixture-${i}`)), error: null })
      .mockResolvedValueOnce({ data: null, error: new Error("RPC unavailable") });
    await expect(loadCrmExportContacts(rpc, crmExportFiltersSchema.parse({})))
      .rejects.toThrow("RPC unavailable");
  });

  it("detects a repeating page instead of looping or duplicating contacts", async () => {
    const page = Array.from({ length: 500 }, (_, i) => contact(`fixture-${i}`));
    const rpc = vi.fn().mockResolvedValue({ data: page, error: null });
    await expect(loadCrmExportContacts(rpc, crmExportFiltersSchema.parse({})))
      .rejects.toThrow("Paginação inválida");
  });
});