import { createSupabaseClient as createClient } from "./supabase.js";
import { logger } from "./logger.js";
import { guestInvitationCopy } from "./guestInvitationCopy.js";
import { corporateInvitationCopy } from "./corporateInvitationCopy.js";
import { customerCommsCopy } from "./customerCommsPolicy.js";

type SupportedLang = "pt" | "en" | "es" | "fr" | "it";
type PushContent = {
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

const ATTACHMENT_LABELS: Record<SupportedLang, Record<string, string>> = {
  pt: { image: "📷 Foto", video: "🎥 Vídeo", audio: "🎤 Áudio", default: "Nova mensagem" },
  en: { image: "📷 Photo", video: "🎥 Video", audio: "🎤 Audio", default: "New message" },
  es: { image: "📷 Foto", video: "🎥 Video", audio: "🎤 Audio", default: "Nuevo mensaje" },
  fr: { image: "📷 Photo", video: "🎥 Vidéo", audio: "🎤 Audio", default: "Nouveau message" },
  it: { image: "📷 Foto", video: "🎥 Video", audio: "🎤 Audio", default: "Nuovo messaggio" },
};

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const COPY: Record<SupportedLang, Record<string, [string, string]>> = {
  pt: {
    connection: ["🤝 Novo pedido de conexão", "Alguém quer se conectar com você."],
    connection_accepted: ["✅ Conexão aceita", "Seu pedido de conexão foi aceito."],
    follow: ["👤 Novo seguidor", "Alguém começou a seguir você."],
    like: ["❤️ Nova curtida", "Alguém curtiu sua publicação."],
    comment: ["💬 Novo comentário", "Alguém comentou na sua publicação."],
    comment_reply: ["💬 Nova resposta", "Alguém respondeu seu comentário."],
    comment_like: ["❤️ Curtida no comentário", "Alguém curtiu seu comentário."],
    mention: ["@ Nova menção", "Alguém mencionou você."],
    company_follow: ["👤 Novo seguidor da empresa", "Alguém começou a seguir sua empresa."],
    event_attendance: ["🎉 Nova confirmação de presença", "Alguém confirmou presença no evento."],
    story_tag: ["📍 Nova marcação", "Alguém marcou você em um Momento."],
    group_request: ["👥 Nova solicitação de grupo", "Há uma nova solicitação para entrar no grupo."],
    group_approved: ["✅ Solicitação aprovada", "Sua entrada no grupo foi aprovada."],
    group_invite: ["👥 Convite para grupo", "Você recebeu um convite para participar de um grupo."],
    job_application: ["💼 Nova candidatura", "Uma nova candidatura foi recebida."],
    poll_vote: ["📊 Novo voto", "Sua enquete recebeu um novo voto."],
    presentation: ["🎬 Nova apresentação disponível", "Há um novo conteúdo disponível para você."],
    credits: ["🎁 Créditos adicionados", "Novos créditos foram adicionados à sua conta."],
    content_unlock: ["📚 Novo conteúdo disponível", "Um novo conteúdo foi liberado para você."],
    market_post: ["📡 Novo post Ideal.BI", "Há uma nova publicação no Ideal.BI."],
  },
  en: {
    connection: ["🤝 New connection request", "Someone wants to connect with you."],
    connection_accepted: ["✅ Connection accepted", "Your connection request was accepted."],
    follow: ["👤 New follower", "Someone started following you."],
    like: ["❤️ New like", "Someone liked your post."],
    comment: ["💬 New comment", "Someone commented on your post."],
    comment_reply: ["💬 New reply", "Someone replied to your comment."],
    comment_like: ["❤️ Comment liked", "Someone liked your comment."],
    mention: ["@ New mention", "Someone mentioned you."],
    company_follow: ["👤 New company follower", "Someone started following your company."],
    event_attendance: ["🎉 New attendance confirmation", "Someone confirmed attendance at the event."],
    story_tag: ["📍 New tag", "Someone tagged you in a Moment."],
    group_request: ["👥 New group request", "There is a new request to join the group."],
    group_approved: ["✅ Request approved", "Your request to join the group was approved."],
    group_invite: ["👥 Group invitation", "You were invited to join a group."],
    job_application: ["💼 New application", "A new job application was received."],
    poll_vote: ["📊 New vote", "Your poll received a new vote."],
    presentation: ["🎬 New presentation available", "New content is available for you."],
    credits: ["🎁 Credits added", "New credits were added to your account."],
    content_unlock: ["📚 New content available", "New content was unlocked for you."],
    market_post: ["📡 New Ideal.BI post", "There is a new post on Ideal.BI."],
  },
  es: {
    connection: ["🤝 Nueva solicitud de conexión", "Alguien quiere conectar contigo."],
    connection_accepted: ["✅ Conexión aceptada", "Tu solicitud de conexión fue aceptada."],
    follow: ["👤 Nuevo seguidor", "Alguien empezó a seguirte."],
    like: ["❤️ Nuevo Me gusta", "A alguien le gustó tu publicación."],
    comment: ["💬 Nuevo comentario", "Alguien comentó tu publicación."],
    comment_reply: ["💬 Nueva respuesta", "Alguien respondió a tu comentario."],
    comment_like: ["❤️ Me gusta en el comentario", "A alguien le gustó tu comentario."],
    mention: ["@ Nueva mención", "Alguien te mencionó."],
    company_follow: ["👤 Nuevo seguidor de la empresa", "Alguien empezó a seguir tu empresa."],
    event_attendance: ["🎉 Nueva confirmación de asistencia", "Alguien confirmó su asistencia al evento."],
    story_tag: ["📍 Nueva etiqueta", "Alguien te etiquetó en un Momento."],
    group_request: ["👥 Nueva solicitud de grupo", "Hay una nueva solicitud para unirse al grupo."],
    group_approved: ["✅ Solicitud aprobada", "Tu solicitud para unirte al grupo fue aprobada."],
    group_invite: ["👥 Invitación al grupo", "Te invitaron a unirte a un grupo."],
    job_application: ["💼 Nueva candidatura", "Se recibió una nueva candidatura."],
    poll_vote: ["📊 Nuevo voto", "Tu encuesta recibió un nuevo voto."],
    presentation: ["🎬 Nueva presentación disponible", "Hay nuevo contenido disponible para ti."],
    credits: ["🎁 Créditos añadidos", "Se añadieron nuevos créditos a tu cuenta."],
    content_unlock: ["📚 Nuevo contenido disponible", "Se desbloqueó nuevo contenido para ti."],
    market_post: ["📡 Nueva publicación de Ideal.BI", "Hay una nueva publicación en Ideal.BI."],
  },
  fr: {
    connection: ["🤝 Nouvelle demande de connexion", "Quelqu’un souhaite se connecter avec vous."],
    connection_accepted: ["✅ Connexion acceptée", "Votre demande de connexion a été acceptée."],
    follow: ["👤 Nouvel abonné", "Quelqu’un a commencé à vous suivre."],
    like: ["❤️ Nouveau J’aime", "Quelqu’un a aimé votre publication."],
    comment: ["💬 Nouveau commentaire", "Quelqu’un a commenté votre publication."],
    comment_reply: ["💬 Nouvelle réponse", "Quelqu’un a répondu à votre commentaire."],
    comment_like: ["❤️ Commentaire aimé", "Quelqu’un a aimé votre commentaire."],
    mention: ["@ Nouvelle mention", "Quelqu’un vous a mentionné."],
    company_follow: ["👤 Nouvel abonné de l’entreprise", "Quelqu’un a commencé à suivre votre entreprise."],
    event_attendance: ["🎉 Nouvelle confirmation de présence", "Quelqu’un a confirmé sa présence à l’événement."],
    story_tag: ["📍 Nouvelle identification", "Quelqu’un vous a identifié dans un Moment."],
    group_request: ["👥 Nouvelle demande de groupe", "Une nouvelle demande d’adhésion au groupe est disponible."],
    group_approved: ["✅ Demande approuvée", "Votre demande d’adhésion au groupe a été approuvée."],
    group_invite: ["👥 Invitation à un groupe", "Vous avez été invité à rejoindre un groupe."],
    job_application: ["💼 Nouvelle candidature", "Une nouvelle candidature a été reçue."],
    poll_vote: ["📊 Nouveau vote", "Votre sondage a reçu un nouveau vote."],
    presentation: ["🎬 Nouvelle présentation disponible", "Un nouveau contenu est disponible pour vous."],
    credits: ["🎁 Crédits ajoutés", "De nouveaux crédits ont été ajoutés à votre compte."],
    content_unlock: ["📚 Nouveau contenu disponible", "Un nouveau contenu a été débloqué pour vous."],
    market_post: ["📡 Nouvelle publication Ideal.BI", "Une nouvelle publication est disponible sur Ideal.BI."],
  },
  it: {
    connection: ["🤝 Nuova richiesta di collegamento", "Qualcuno vuole collegarsi con te."],
    connection_accepted: ["✅ Collegamento accettato", "La tua richiesta di collegamento è stata accettata."],
    follow: ["👤 Nuovo follower", "Qualcuno ha iniziato a seguirti."],
    like: ["❤️ Nuovo Mi piace", "A qualcuno è piaciuto il tuo post."],
    comment: ["💬 Nuovo commento", "Qualcuno ha commentato il tuo post."],
    comment_reply: ["💬 Nuova risposta", "Qualcuno ha risposto al tuo commento."],
    comment_like: ["❤️ Commento apprezzato", "A qualcuno è piaciuto il tuo commento."],
    mention: ["@ Nuova menzione", "Qualcuno ti ha menzionato."],
    company_follow: ["👤 Nuovo follower dell’azienda", "Qualcuno ha iniziato a seguire la tua azienda."],
    event_attendance: ["🎉 Nuova conferma di partecipazione", "Qualcuno ha confermato la partecipazione all’evento."],
    story_tag: ["📍 Nuovo tag", "Qualcuno ti ha taggato in un Momento."],
    group_request: ["👥 Nuova richiesta per il gruppo", "C’è una nuova richiesta per entrare nel gruppo."],
    group_approved: ["✅ Richiesta approvata", "La tua richiesta di entrare nel gruppo è stata approvata."],
    group_invite: ["👥 Invito al gruppo", "Sei stato invitato a entrare in un gruppo."],
    job_application: ["💼 Nuova candidatura", "È stata ricevuta una nuova candidatura."],
    poll_vote: ["📊 Nuovo voto", "Il tuo sondaggio ha ricevuto un nuovo voto."],
    presentation: ["🎬 Nuova presentazione disponibile", "È disponibile un nuovo contenuto per te."],
    credits: ["🎁 Crediti aggiunti", "Sono stati aggiunti nuovi crediti al tuo account."],
    content_unlock: ["📚 Nuovo contenuto disponibile", "È stato sbloccato un nuovo contenuto per te."],
    market_post: ["📡 Nuovo post Ideal.BI", "C’è un nuovo post su Ideal.BI."],
  },
};

function normalizeLang(value: unknown): SupportedLang {
  const lang = String(value ?? "pt").toLowerCase().split("-")[0];
  return lang === "en" || lang === "es" || lang === "fr" || lang === "it" ? lang : "pt";
}

function inferType(title: string, data?: Record<string, unknown>): string | null {
  const explicit = String(data?.notificationType ?? data?.type ?? "").toLowerCase();
  if (explicit === "direct_message" || explicit === "group_message") return explicit;
  if (explicit && COPY.pt[explicit]) return explicit;
  const text = title.toLowerCase();
  if (text.includes("conexão aceita")) return "connection_accepted";
  if (text.includes("conexão")) return "connection";
  if (text.includes("seguidor na empresa")) return "company_follow";
  if (text.includes("seguidor")) return "follow";
  if (text.includes("respondeu")) return "comment_reply";
  if (text.includes("curtiu seu comentário")) return "comment_like";
  if (text.includes("curtiu") || text.includes("curtida")) return "like";
  if (text.includes("coment")) return "comment";
  if (text.includes("mencion")) return "mention";
  if (text.includes("marcou você")) return "story_tag";
  if (text.includes("presença")) return "event_attendance";
  if (text.includes("solicitação aprovada")) return "group_approved";
  if (text.includes("solicitação") && text.includes("grupo")) return "group_request";
  if (text.includes("convite") && text.includes("grupo")) return "group_invite";
  if (text.includes("candidatura")) return "job_application";
  if (text.includes("voto")) return "poll_vote";
  if (text.includes("apresentação")) return "presentation";
  if (text.includes("crédito")) return "credits";
  if (text.includes("conteúdo")) return "content_unlock";
  if (text.includes("ideal.bi")) return "market_post";
  return null;
}

export function localizePushContent(content: PushContent, langValue: unknown): PushContent {
  if (content.data?.type === "customer_comms") {
    const kind = content.data.comms_kind;
    const copy = customerCommsCopy(langValue, kind === "inactive" || kind === "no_first_use" ? kind : "release");
    return { ...content, title: copy.title, body: copy.body };
  }
  if (content.data?.type === "corporate_invitation") {
    const copy = corporateInvitationCopy(langValue);
    return { ...content, title: copy.title, body: copy.body };
  }
  const lang = normalizeLang(langValue);
  if (content.data?.type === "individual_guest_invitation") {
    const copy=guestInvitationCopy(lang);
    return {...content,title:copy.title,body:copy.body};
  }
  if (lang === "pt") return content;
  const type = inferType(content.title, content.data);
  if (type === "direct_message" || type === "group_message") {
    const preserveBody = content.data?.preserveBody === true;
    const attachmentKind = String(content.data?.attachmentKind ?? "default");
    const body = preserveBody
      ? content.body
      : ATTACHMENT_LABELS[lang][attachmentKind] ?? ATTACHMENT_LABELS[lang].default;
    const senderName = String(content.data?.senderName ?? "").trim();
    const groupName = String(content.data?.groupName ?? "").trim();
    const title = type === "group_message" && senderName && groupName
      ? lang === "en" ? `${senderName} in ${groupName}`
      : lang === "es" ? `${senderName} en ${groupName}`
      : lang === "fr" ? `${senderName} dans ${groupName}`
      : `${senderName} in ${groupName}`
      : content.title;
    return { ...content, title, body };
  }
  if (!type) return content;
  const translated = COPY[lang][type];
  return translated ? { ...content, title: translated[0], body: translated[1] } : content;
}

export async function localizePushForUser(userId: string, content: PushContent): Promise<PushContent> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("lang")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    logger.warn({ stage: "recipient_language", outcome: "unavailable", count: 1 }, "push: failed to resolve recipient language");
    return content;
  }
  return localizePushContent(content, data?.lang);
}

export async function localizeExpoMessagesByToken<T extends { to: string; title?: string; body?: string; data?: Record<string, unknown> }>(
  messages: T[],
): Promise<T[]> {
  const tokens = [...new Set(messages.map((message) => message.to))];
  if (!tokens.length) return messages;
  const { data: tokenRows, error: tokenError } = await supabaseAdmin
    .from("push_tokens")
    .select("token,user_id")
    .in("token", tokens);
  if (tokenError) {
    logger.warn({ stage: "token_localization", outcome: "unavailable" }, "push: failed to resolve token owners for localization");
    return messages;
  }
  const userIds = [...new Set((tokenRows ?? []).map((row) => row.user_id).filter(Boolean))] as string[];
  const { data: profiles, error: profilesError } = userIds.length
    ? await supabaseAdmin.from("profiles").select("id,lang").in("id", userIds)
    : { data: [], error: null };
  if (profilesError) {
    logger.warn({ stage: "recipient_language", outcome: "unavailable" }, "push: failed to resolve recipient languages");
    return messages;
  }
  const userByToken = new Map((tokenRows ?? []).map((row) => [row.token, row.user_id]));
  const langByUser = new Map((profiles ?? []).map((profile) => [profile.id, profile.lang]));
  return messages.map((message) => {
    if (!message.title || !message.body) return message;
    const userId = userByToken.get(message.to);
    const localized = localizePushContent(
      { title: message.title, body: message.body, data: message.data },
      userId ? langByUser.get(userId) : "pt",
    );
    return { ...message, title: localized.title, body: localized.body };
  });
}