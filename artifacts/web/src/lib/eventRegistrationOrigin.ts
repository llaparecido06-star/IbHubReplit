import type { EventRegistration } from "../services/adminApi";

export function eventRegistrationOrigin(registration: Pick<EventRegistration, "referral_link_id" | "referral_origin">) {
  if (registration.referral_origin) return registration.referral_origin;
  // Safe during a staggered API/web release. Never treat missing metadata as
  // proof that an existing referral was absent.
  return registration.referral_link_id
    ? {
        status: "unavailable" as const,
        label: "Detalhes da origem indisponíveis",
        code: null,
        detail: "Existe um link associado. Atualize a página após a publicação da API para consultar a origem.",
      }
    : {
        status: "unrecorded" as const,
        label: "Sem indicação registrada",
        code: null,
        detail: "Esta inscrição não possui link de convite associado. Não é possível determinar a origem.",
      };
}
