import { describe, expect, it } from "vitest";
import { localizePushContent } from "../lib/notificationLocalization.js";

describe("notification localization", () => {
  it.each([
    ["en", "🤝 New connection request", "Someone wants to connect with you."],
    ["es", "🤝 Nueva solicitud de conexión", "Alguien quiere conectar contigo."],
    ["fr", "🤝 Nouvelle demande de connexion", "Quelqu’un souhaite se connecter avec vous."],
    ["it", "🤝 Nuova richiesta di collegamento", "Qualcuno vuole collegarsi con te."],
  ])("localizes connection notifications for %s", (lang, title, body) => {
    expect(localizePushContent({
      title: "🤝 Novo pedido de conexão",
      body: "Ana quer se conectar com você",
      data: { type: "connection" },
    }, lang)).toMatchObject({ title, body });
  });

  it("keeps Portuguese as the fallback", () => {
    const content = {
      title: "💬 Ana comentou na sua publicação",
      body: "Veja o que disseram.",
      data: { type: "comment" },
    };
    expect(localizePushContent(content, null)).toEqual(content);
    expect(localizePushContent(content, "unknown")).toEqual(content);
  });

  it("does not alter user-authored chat content", () => {
    const content = {
      title: "Ana",
      body: "Mensagem escrita pela pessoa",
      data: { type: "message" },
    };
    expect(localizePushContent(content, "en")).toEqual(content);
  });

  it("localizes generated attachment previews without translating authored messages", () => {
    expect(localizePushContent({
      title: "Ana",
      body: "📷 Foto",
      data: { type: "direct_message", attachmentKind: "image", preserveBody: false },
    }, "en")).toMatchObject({ title: "Ana", body: "📷 Photo" });

    expect(localizePushContent({
      title: "Ana",
      body: "Texto escrito pela pessoa",
      data: { type: "direct_message", attachmentKind: "text", preserveBody: true },
    }, "es")).toMatchObject({ title: "Ana", body: "Texto escrito pela pessoa" });
  });
});