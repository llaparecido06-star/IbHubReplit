interface ReferralLink {
  id: string;
  event_slug: string;
  code: string;
  display_name: string;
}

export function registrationOrigin(
  registration: { referral_link_id: string | null; event_slug: string },
  links: ReadonlyMap<string, ReferralLink>,
) {
  if (!registration.referral_link_id) {
    return {
      status: "unrecorded" as const,
      label: "Sem indicação registrada",
      code: null,
      detail: "Esta inscrição não possui link de convite associado. Não é possível determinar a origem.",
    };
  }
  const link = links.get(registration.referral_link_id);
  if (!link || link.event_slug !== registration.event_slug) {
    return {
      status: "unavailable" as const,
      label: "Link de convite não localizado",
      code: null,
      detail: "Existe uma indicação registrada, mas os dados do link não estão disponíveis neste evento.",
    };
  }
  return {
    status: "recorded" as const,
    label: link.display_name.trim() || link.code,
    code: link.code,
    detail: "Origem identificada pelo link associado à inscrição.",
  };
}
