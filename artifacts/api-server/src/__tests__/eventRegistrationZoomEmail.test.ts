import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const state = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../lib/config.js", () => ({ config: {} }));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({ rpc: state.rpc }),
}));
vi.mock("../lib/logger.js", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import router, { buildConfirmationEmail } from "../routes/eventRegistrations.js";

const app = express();
app.use(express.json(), router);
const webinar = "https://us06web.zoom.us/j/86123624156";
const registration = {
  name: "Participante de teste",
  email: "participant@example.test",
  whatsapp: "11999999999",
};

beforeEach(() => {
  vi.clearAllMocks();
  state.rpc.mockResolvedValue({ data: { id: "fixture-registration" }, error: null });
});

describe("event registration Zoom confirmation", () => {
  it("includes the exact Zoom URL in the button, visible fallback and calendar", () => {
    const html = buildConfirmationEmail("Participante");
    expect(html).toContain(`href="${webinar}"`);
    expect(html).toContain("ACESSAR O WEBINAR NO ZOOM");
    expect(html).toContain(`>${webinar}</a>`);
    expect(html).toContain(`location=${encodeURIComponent(webinar)}`);
    expect(html).not.toContain("Os detalhes de acesso ao evento serão enviados");
  });

  it("escapes the participant name without changing the webinar destination", () => {
    const html = buildConfirmationEmail('<script>alert("fixture")</script>');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain(`href="${webinar}"`);
  });

  it("enqueues the new confirmation atomically with the registration, without direct sending", async () => {
    const response = await request(app).post("/event-registrations").send(registration);
    expect(response.status).toBe(201);
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.rpc).toHaveBeenCalledWith("create_event_registration_with_email_v2", expect.objectContaining({
      p_event_slug: "ibhub-lancamento-outubro-2026",
      p_email_payload: expect.objectContaining({
        kind: "eventRegistration",
        email: registration.email,
        subject: "Inscrição confirmada, seu link de acesso ao webinar do IBHub",
        html: expect.stringContaining(`href="${webinar}"`),
      }),
    }));
  });

  it("preserves the duplicate-registration response and adds no separate email job", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { code: "23505" } });
    const response = await request(app).post("/event-registrations").send(registration);
    expect(response.status).toBe(409);
    expect(response.body.error).toBe("ALREADY_REGISTERED");
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid registrations before queueing an email", async () => {
    const response = await request(app).post("/event-registrations").send({ ...registration, email: "invalid" });
    expect(response.status).toBe(400);
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
