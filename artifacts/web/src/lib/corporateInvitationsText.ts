import i18n from "@/i18n";

type Lang = "pt" | "en" | "es" | "fr" | "it";
const T = {
  pt: {
    discard: "Descartar solicitação congelada", discardConfirm: "Descartar a solicitação congelada? Faça isso somente depois de atualizar a lista e conferir que o aceite não foi gravado.",
    entry: "Convites corporativos", entrySub: "Veja convites de empresas para reservar uma licença",
    title: "Convites corporativos", back: "Voltar",
    intro: "Convites enviados ao e-mail verificado desta conta. Aceitar apenas confirma a reserva da licença; nenhum plano, crédito ou benefício é ativado agora.",
    howTitle: "Recebeu um convite por e-mail?",
    how: "Entre ou cadastre-se com o mesmo e-mail que recebeu o convite. Quem ainda não tem conta pode criar uma, confirmar o e-mail e entrar. Depois volte a esta página. Os links do e-mail não carregam código de acesso.",
    loading: "Carregando convites...", errLoad: "Não foi possível carregar os convites.", retry: "Tentar novamente", refresh: "Atualizar",
    emptyTitle: "Nenhum convite pendente", emptyBody: "Quando uma empresa convidar o e-mail desta conta, o convite aparece aqui.",
    seat: "Licença", plan: "Plano de referência", expires: "Válido até", expired: "Convite expirado",
    accept: "Aceitar reserva", accepting: "Confirmando...", confirmTitle: "Confirmar reserva da licença",
    confirmBody: "Você confirma a reserva da licença {seat} de {company}. Isso não ativa plano, créditos nem benefícios.",
    confirm: "Confirmar", cancel: "Cancelar",
    ok: "Reserva confirmada (versão {v}). Seus benefícios ainda não estão ativos.", replayed: "Resultado da solicitação anterior recuperado.",
    uncertain: "Resultado incerto: o aceite pode ter sido gravado. Reenvie a mesma solicitação para recuperar o resultado.", resend: "Reenviar a mesma solicitação",
    conflict: "O convite mudou ou não está mais disponível. A lista foi atualizada.", denied: "Este convite não corresponde ao e-mail verificado desta conta.", session: "Sessão indisponível. Entre novamente.",
  },
  en: {
    discard: "Discard frozen request", discardConfirm: "Discard the frozen request? Do this only after refreshing the list and checking that the acceptance was not recorded.",
    entry: "Corporate invitations", entrySub: "See company invitations to reserve a seat",
    title: "Corporate invitations", back: "Back",
    intro: "Invitations sent to this account's verified email. Accepting only confirms the seat reservation; no plan, credits or benefits are activated now.",
    howTitle: "Got an invitation by email?",
    how: "Sign in or sign up with the same email that received the invitation. New users can create an account, verify the email and sign in. Then return to this page. Email links never carry an access token.",
    loading: "Loading invitations...", errLoad: "Could not load invitations.", retry: "Try again", refresh: "Refresh",
    emptyTitle: "No pending invitations", emptyBody: "When a company invites this account's email, the invitation shows up here.",
    seat: "Seat", plan: "Reference plan", expires: "Valid until", expired: "Invitation expired",
    accept: "Accept reservation", accepting: "Confirming...", confirmTitle: "Confirm seat reservation",
    confirmBody: "You are confirming seat {seat} at {company}. This does not activate a plan, credits or benefits.",
    confirm: "Confirm", cancel: "Cancel",
    ok: "Reservation confirmed (version {v}). Your benefits are not active yet.", replayed: "Result of the previous request recovered.",
    uncertain: "Uncertain result: the acceptance may have been recorded. Resend the same request to recover the result.", resend: "Resend the same request",
    conflict: "The invitation changed or is no longer available. The list was refreshed.", denied: "This invitation does not match this account's verified email.", session: "Session unavailable. Sign in again.",
  },
  es: {
    discard: "Descartar solicitud congelada", discardConfirm: "¿Descartar la solicitud congelada? Hazlo solo después de actualizar la lista y comprobar que la aceptación no se registró.",
    entry: "Invitaciones corporativas", entrySub: "Consulta invitaciones de empresas para reservar una licencia",
    title: "Invitaciones corporativas", back: "Volver",
    intro: "Invitaciones enviadas al correo verificado de esta cuenta. Aceptar solo confirma la reserva de la licencia; ningún plan, crédito o beneficio se activa ahora.",
    howTitle: "¿Recibiste una invitación por correo?",
    how: "Inicia sesión o regístrate con el mismo correo que recibió la invitación. Quien aún no tiene cuenta puede crearla, confirmar el correo e iniciar sesión. Luego vuelve a esta página. Los enlaces del correo no llevan ningún token de acceso.",
    loading: "Cargando invitaciones...", errLoad: "No se pudieron cargar las invitaciones.", retry: "Intentar de nuevo", refresh: "Actualizar",
    emptyTitle: "Sin invitaciones pendientes", emptyBody: "Cuando una empresa invite el correo de esta cuenta, la invitación aparecerá aquí.",
    seat: "Licencia", plan: "Plan de referencia", expires: "Válido hasta", expired: "Invitación expirada",
    accept: "Aceptar reserva", accepting: "Confirmando...", confirmTitle: "Confirmar reserva de licencia",
    confirmBody: "Confirmas la reserva de la licencia {seat} de {company}. Esto no activa plan, créditos ni beneficios.",
    confirm: "Confirmar", cancel: "Cancelar",
    ok: "Reserva confirmada (versión {v}). Tus beneficios aún no están activos.", replayed: "Se recuperó el resultado de la solicitud anterior.",
    uncertain: "Resultado incierto: la aceptación pudo haberse registrado. Reenvía la misma solicitud para recuperar el resultado.", resend: "Reenviar la misma solicitud",
    conflict: "La invitación cambió o ya no está disponible. La lista se actualizó.", denied: "Esta invitación no corresponde al correo verificado de esta cuenta.", session: "Sesión no disponible. Inicia sesión de nuevo.",
  },
  fr: {
    discard: "Abandonner la demande figée", discardConfirm: "Abandonner la demande figée ? Ne le faites qu'après avoir actualisé la liste et vérifié que l'acceptation n'a pas été enregistrée.",
    entry: "Invitations d'entreprise", entrySub: "Consultez les invitations d'entreprises pour réserver une licence",
    title: "Invitations d'entreprise", back: "Retour",
    intro: "Invitations envoyées à l'e-mail vérifié de ce compte. Accepter confirme seulement la réservation de la licence ; aucun forfait, crédit ou avantage n'est activé maintenant.",
    howTitle: "Vous avez reçu une invitation par e-mail ?",
    how: "Connectez-vous ou inscrivez-vous avec l'e-mail qui a reçu l'invitation. Les nouveaux utilisateurs peuvent créer un compte, vérifier l'e-mail et se connecter. Revenez ensuite sur cette page. Les liens de l'e-mail ne contiennent aucun jeton d'accès.",
    loading: "Chargement des invitations...", errLoad: "Impossible de charger les invitations.", retry: "Réessayer", refresh: "Actualiser",
    emptyTitle: "Aucune invitation en attente", emptyBody: "Lorsqu'une entreprise invite l'e-mail de ce compte, l'invitation apparaît ici.",
    seat: "Licence", plan: "Forfait de référence", expires: "Valable jusqu'au", expired: "Invitation expirée",
    accept: "Accepter la réservation", accepting: "Confirmation...", confirmTitle: "Confirmer la réservation de la licence",
    confirmBody: "Vous confirmez la réservation de la licence {seat} de {company}. Cela n'active ni forfait, ni crédits, ni avantages.",
    confirm: "Confirmer", cancel: "Annuler",
    ok: "Réservation confirmée (version {v}). Vos avantages ne sont pas encore actifs.", replayed: "Résultat de la demande précédente récupéré.",
    uncertain: "Résultat incertain : l'acceptation a peut-être été enregistrée. Renvoyez la même demande pour récupérer le résultat.", resend: "Renvoyer la même demande",
    conflict: "L'invitation a changé ou n'est plus disponible. La liste a été actualisée.", denied: "Cette invitation ne correspond pas à l'e-mail vérifié de ce compte.", session: "Session indisponible. Reconnectez-vous.",
  },
  it: {
    discard: "Scarta la richiesta congelata", discardConfirm: "Scartare la richiesta congelata? Fallo solo dopo aver aggiornato l'elenco e verificato che l'accettazione non sia stata registrata.",
    entry: "Inviti aziendali", entrySub: "Vedi gli inviti delle aziende per riservare una licenza",
    title: "Inviti aziendali", back: "Indietro",
    intro: "Inviti inviati all'e-mail verificata di questo account. Accettare conferma solo la prenotazione della licenza; nessun piano, credito o vantaggio viene attivato ora.",
    howTitle: "Hai ricevuto un invito via e-mail?",
    how: "Accedi o registrati con la stessa e-mail che ha ricevuto l'invito. I nuovi utenti possono creare un account, verificare l'e-mail e accedere. Poi torna a questa pagina. I link dell'e-mail non contengono alcun token di accesso.",
    loading: "Caricamento inviti...", errLoad: "Impossibile caricare gli inviti.", retry: "Riprova", refresh: "Aggiorna",
    emptyTitle: "Nessun invito in sospeso", emptyBody: "Quando un'azienda invita l'e-mail di questo account, l'invito compare qui.",
    seat: "Licenza", plan: "Piano di riferimento", expires: "Valido fino al", expired: "Invito scaduto",
    accept: "Accetta la prenotazione", accepting: "Conferma in corso...", confirmTitle: "Conferma la prenotazione della licenza",
    confirmBody: "Confermi la prenotazione della licenza {seat} di {company}. Questo non attiva piano, crediti né vantaggi.",
    confirm: "Conferma", cancel: "Annulla",
    ok: "Prenotazione confermata (versione {v}). I tuoi vantaggi non sono ancora attivi.", replayed: "Risultato della richiesta precedente recuperato.",
    uncertain: "Risultato incerto: l'accettazione potrebbe essere stata registrata. Reinvia la stessa richiesta per recuperare il risultato.", resend: "Reinvia la stessa richiesta",
    conflict: "L'invito è cambiato o non è più disponibile. L'elenco è stato aggiornato.", denied: "Questo invito non corrisponde all'e-mail verificata di questo account.", session: "Sessione non disponibile. Accedi di nuovo.",
  },
} as const;

export type CorporateInviteKey = keyof typeof T.pt;
export function corporateInviteLang(): Lang {
  const l = (i18n.language || "pt").slice(0, 2).toLowerCase();
  return (["pt", "en", "es", "fr", "it"].includes(l) ? l : "pt") as Lang;
}
export function ci(key: CorporateInviteKey, vars: Record<string, string | number> = {}): string {
  let s: string = T[corporateInviteLang()][key];
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
