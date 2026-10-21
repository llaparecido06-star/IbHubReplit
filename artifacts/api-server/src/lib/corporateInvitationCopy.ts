const messages = {
  pt: ["Convite Corporativo ibhub", "Você recebeu um convite Corporativo. Entre com o e-mail convidado para conferir e confirmar sua licença.", "Ver convite", "A confirmação reserva sua licença. O contrato, os acessos e os créditos ainda dependem de ativação manual. O convite vale por até 7 dias. Se ainda não tem conta, cadastre-se com este e-mail e confirme-o. Nenhuma compra é necessária."],
  en: ["ibhub Corporate invitation", "You received a Corporate invitation. Sign in with the invited email to review and confirm your seat.", "View invitation", "Confirmation reserves your seat. The contract, access and credits still require manual activation. The invitation is valid for up to 7 days. If you do not have an account, register with this email and verify it. No purchase is required."],
  es: ["Invitación Corporativa ibhub", "Recibiste una invitación Corporativa. Inicia sesión con el correo invitado para revisar y confirmar tu plaza.", "Ver invitación", "La confirmación reserva tu plaza. El contrato, los accesos y los créditos aún requieren activación manual. La invitación es válida hasta 7 días. Si no tienes cuenta, regístrate con este correo y verifícalo. No necesitas comprar nada."],
  fr: ["Invitation Entreprise ibhub", "Vous avez reçu une invitation Entreprise. Connectez-vous avec l’adresse invitée pour consulter et confirmer votre place.", "Voir l’invitation", "La confirmation réserve votre place. Le contrat, les accès et les crédits nécessitent encore une activation manuelle. L’invitation est valable jusqu’à 7 jours. Sans compte, inscrivez-vous avec cette adresse et vérifiez-la. Aucun achat n’est nécessaire."],
  it: ["Invito Aziendale ibhub", "Hai ricevuto un invito Aziendale. Accedi con l’indirizzo invitato per consultare e confermare il tuo posto.", "Visualizza invito", "La conferma riserva il tuo posto. Il contratto, gli accessi e i crediti richiedono ancora l’attivazione manuale. L’invito è valido per un massimo di 7 giorni. Se non hai un account, registrati con questa email e verificala. Non è necessario alcun acquisto."],
} as const;
export function corporateInvitationCopy(language: unknown) {
  const lang = String(language ?? "pt").toLowerCase().split(/[-_]/)[0];
  const row = messages[lang as keyof typeof messages] ?? messages.pt;
  return { title: row[0], body: row[1], button: row[2], note: row[3] };
}
// Production origin checked against deployment metadata; never a bearer link.
export const CORPORATE_INVITATION_URL = "https://www.ibhub.com.br/convites-corporativos";
export function corporateInvitationHtml(language: unknown) {
  const c = corporateInvitationCopy(language);
  const esc = (s: string) => s.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
  return `<div style="background:#f4f5f7;padding:24px;font-family:Arial,sans-serif;color:#101e2b"><div style="max-width:560px;margin:auto;background:white;padding:28px;border-radius:12px"><p style="font-size:26px;font-weight:bold">ibhub</p><h1>${esc(c.title)}</h1><p>${esc(c.body)}</p><p><a href="${CORPORATE_INVITATION_URL}" style="display:inline-block;padding:14px;background:#D1A859;color:#101e2b">${esc(c.button)}</a></p><p>${esc(c.note)}</p><p><a href="${CORPORATE_INVITATION_URL}">${CORPORATE_INVITATION_URL}</a></p></div></div>`;
}
