const messages = {
  pt: ["Convite Corporativo ibhub", "Você recebeu um convite Corporativo. Entre com o e-mail convidado para conferir e confirmar sua licença.", "Ver convite", "A confirmação reserva sua licença. Os benefícios ficam disponíveis somente enquanto o contrato estiver ativo e válido. O convite vale por até 7 dias. Se ainda não tem conta, cadastre-se com este e-mail e confirme-o. Nenhum pagamento é solicitado."],
  en: ["ibhub Corporate invitation", "You received a Corporate invitation. Sign in with the invited email to review and confirm your seat.", "View invitation", "Confirmation reserves your seat. Benefits are available only while the contract is active and valid. The invitation is valid for up to 7 days. If you do not have an account, register with this email and verify it. No payment is requested."],
  es: ["Invitación Corporativa ibhub", "Recibiste una invitación Corporativa. Inicia sesión con el correo invitado para revisar y confirmar tu plaza.", "Ver invitación", "La confirmación reserva tu plaza. Los beneficios están disponibles solo mientras el contrato esté activo y vigente. La invitación es válida hasta 7 días. Si no tienes cuenta, regístrate con este correo y verifícalo. No se solicita ningún pago."],
  fr: ["Invitation Entreprise ibhub", "Vous avez reçu une invitation Entreprise. Connectez-vous avec l’adresse invitée pour consulter et confirmer votre place.", "Voir l’invitation", "La confirmation réserve votre place. Les avantages ne sont disponibles que tant que le contrat est actif et valide. L’invitation est valable jusqu’à 7 jours. Sans compte, inscrivez-vous avec cette adresse et vérifiez-la. Aucun paiement n’est demandé."],
  it: ["Invito Aziendale ibhub", "Hai ricevuto un invito Aziendale. Accedi con l’indirizzo invitato per consultare e confermare il tuo posto.", "Visualizza invito", "La conferma riserva il tuo posto. I vantaggi sono disponibili solo finché il contratto è attivo e valido. L’invito è valido per un massimo di 7 giorni. Se non hai un account, registrati con questa email e verificala. Non viene richiesto alcun pagamento."],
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
