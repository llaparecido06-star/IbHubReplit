import { describe, expect, it } from "vitest";
import { buildSubscriptionActivatedHtml } from "../lib/emailTemplates.js";
import { transactionalEmailPayloadSchema } from "../lib/emailQueue.js";

const baseOptions = {
  name: "Ana & Filhos <script>",
  planName: "Profissional",
  subtitle: "Inteligência para o mercado",
  description: "Acesso completo aos recursos profissionais.",
  features: [
    "mercado:feed",
    "mercado:busca",
    "mercado:apresentacoes",
  ],
  aiSearchCredits: 150,
  revealCredits: 20,
  billingCycle: "mensal" as const,
  provider: "stripe" as const,
};

describe("subscription activation email", () => {
  it("describes the plan, access and monthly credit allowances", () => {
    const html = buildSubscriptionActivatedHtml(baseOptions);

    expect(html).toContain("Assinatura confirmada");
    expect(html).toContain("Plano Profissional");
    expect(html).toContain("Feed exclusivo com análises");
    expect(html).toContain("Buscas em bases de importadores");
    expect(html).toContain(">150<");
    expect(html).toContain(">20<");
    expect(html).toContain("ACESSAR MEUS BENEFÍCIOS");
    expect(html).toContain("Ciclo mensal");
  });

  it("escapes subscriber and plan-controlled text", () => {
    const html = buildSubscriptionActivatedHtml(baseOptions);

    expect(html).toContain("Ana &amp; Filhos &lt;script&gt;");
    expect(html).not.toContain("Ana & Filhos <script>");
  });

  it("accepts the durable queue payload kind", () => {
    const parsed = transactionalEmailPayloadSchema.safeParse({
      kind: "subscriptionActivated",
      email: "ana@example.com",
      name: "Ana",
      subject: "Assinatura confirmada",
      html: buildSubscriptionActivatedHtml(baseOptions),
    });

    expect(parsed.success).toBe(true);
  });
});