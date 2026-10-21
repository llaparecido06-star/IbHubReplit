const copy = {
  pt: ["Convite para compartilhar um plano ibhub", "Você recebeu um convite de acesso compartilhado. Abra sua conta para conferir e aceitar o convite disponível.", "Ver convite", "O convite é válido por até 7 dias. Aceitar exige entrar na sua própria conta. Nenhuma compra é necessária."],
  en: ["Invitation to share an ibhub plan", "You received a shared-access invitation. Open your account to review and accept the available invitation.", "View invitation", "The invitation is valid for up to 7 days. Sign in to your own account to accept. No purchase is required."],
  es: ["Invitación para compartir un plan ibhub", "Recibiste una invitación de acceso compartido. Abre tu cuenta para revisar y aceptar la invitación disponible.", "Ver invitación", "La invitación es válida hasta 7 días. Inicia sesión en tu propia cuenta para aceptar. No necesitas comprar nada."],
  fr: ["Invitation à partager un abonnement ibhub", "Vous avez reçu une invitation à un accès partagé. Ouvrez votre compte pour consulter et accepter l'invitation disponible.", "Voir l'invitation", "L'invitation est valable jusqu'à 7 jours. Connectez-vous à votre propre compte pour accepter. Aucun achat n'est nécessaire."],
  it: ["Invito a condividere un piano ibhub", "Hai ricevuto un invito all'accesso condiviso. Apri il tuo account per consultare e accettare l'invito disponibile.", "Visualizza invito", "L'invito è valido per un massimo di 7 giorni. Accedi al tuo account per accettare. Non è necessario alcun acquisto."],
} as const;
export function guestInvitationCopy(language: unknown) {
  const lang=String(language??"pt").toLowerCase().split(/[-_]/)[0];
  const row=copy[lang as keyof typeof copy]??copy.pt;
  return {title:row[0],body:row[1],button:row[2],note:row[3]};
}
// Canonical production origin verified with deployment metadata, not dev domains.
export const GUEST_INVITATION_URL="https://www.ibhub.com.br/minha-conta";
const escape=(value:string)=>value.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
export function guestInvitationHtml(language:unknown) {
  const c=guestInvitationCopy(language);
  return `<div style="background:#f4f5f7;padding:32px;font-family:Arial,sans-serif;color:#101e2b"><div style="max-width:560px;margin:auto;background:#fff;padding:32px;border-radius:12px"><p style="font-size:26px;font-weight:bold">ibhub</p><h1 style="font-size:22px">${escape(c.title)}</h1><p>${escape(c.body)}</p><p style="margin:28px 0"><a href="${GUEST_INVITATION_URL}" style="background:#D1A859;color:#101e2b;padding:14px 22px;text-decoration:none;border-radius:6px;display:inline-block">${escape(c.button)}</a></p><p>${escape(c.note)}</p><p><a href="${GUEST_INVITATION_URL}">${GUEST_INVITATION_URL}</a></p></div></div>`;
}
