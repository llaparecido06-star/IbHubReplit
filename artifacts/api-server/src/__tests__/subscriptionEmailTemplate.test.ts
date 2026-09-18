import { describe, expect, it } from "vitest";
import {
  buildSubscriptionActivatedHtml,
  buildSubscriptionCancelledHtml,
  buildSubscriptionPaymentFailedHtml,
} from "../lib/emailTemplates.js";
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

describe("subscription lifecycle emails", () => {
  it("guides the subscriber to regularize a failed payment", () => {
    const html = buildSubscriptionPaymentFailedHtml({
      name: "Ana",
      planName: "Profissional",
      paymentUrl: "https://invoice.stripe.com/example",
    });

    expect(html).toContain("Problema com o pagamento");
    expect(html).toContain("REGULARIZAR PAGAMENTO");
    expect(html).toContain("https://invoice.stripe.com/example");
    expect(html).toContain("evitar a interrupção");
  });

  it("informs the final access date for a scheduled cancellation", () => {
    const html = buildSubscriptionCancelledHtml({
      name: "Ana",
      planName: "Profissional",
      accessUntil: "2099-01-20T12:00:00.000Z",
      provider: "stripe",
    });

    expect(html).toContain("Cancelamento confirmado");
    expect(html).toContain("20 de janeiro de 2099");
    expect(html).toContain("permanecem disponíveis");
    expect(html).toContain("plano gratuito");
  });

  it.each(["subscriptionPaymentFailed", "subscriptionCancelled"] as const)(
    "accepts the %s durable queue payload kind",
    (kind) => {
      const parsed = transactionalEmailPayloadSchema.safeParse({
        kind,
        email: "ana@example.com",
        name: "Ana",
        subject: "Atualização da assinatura",
        html: "<html><body>Atualização</body></html>",
      });
      expect(parsed.success).toBe(true);
    },
  );
});