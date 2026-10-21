// Localized copy for the individual guest benefit (pt, en, es, fr, it).
type Row = [string, string, string, string, string];
const ROWS: Record<string, Row> = {
  title: ["Acesso para um convidado", "Access for one guest", "Acceso para un invitado", "Accès pour un invité", "Accesso per un ospite"],
  intro: ["Seu plano Enterprise inclui um acesso adicional para uma pessoa de sua escolha, com os mesmos recursos do plano e carteiras de IA e revelações compartilhadas. Não há senha compartilhada nem poderes de titular.", "Your Enterprise plan includes one extra seat for a person you choose, with the same plan features and shared AI and reveal wallets. No password is shared and no owner powers are granted.", "Su plan Enterprise incluye un acceso adicional para una persona de su elección, con los mismos recursos del plan y billeteras de IA y revelaciones compartidas. No se comparte contraseña ni permisos de titular.", "Votre forfait Enterprise inclut un accès supplémentaire pour la personne de votre choix, avec les mêmes fonctions et des portefeuilles IA et révélations partagés. Aucun mot de passe n'est partagé et aucun pouvoir de titulaire n'est accordé.", "Il tuo piano Enterprise include un accesso aggiuntivo per una persona di tua scelta, con le stesse funzioni e portafogli IA e rivelazioni condivisi. Nessuna password condivisa e nessun potere da titolare."],
  how: ["Informe o nome de usuário de alguém que já tem conta. O convite fica disponível na conta por 7 dias. Um aviso será enviado ao e-mail verificado e por push nos dispositivos habilitados.", "Enter the username of someone who already has an account. The invitation is available in their account for 7 days. A notice will be sent to their verified email and by push on enabled devices.", "Indique el nombre de usuario de alguien que ya tiene cuenta. La invitación estará disponible en su cuenta durante 7 días. Se enviará un aviso al correo verificado y por push a los dispositivos habilitados.", "Saisissez le nom d'utilisateur d'une personne ayant déjà un compte. L'invitation reste disponible dans son compte pendant 7 jours. Un avis sera envoyé à son adresse e-mail vérifiée et par push sur les appareils autorisés.", "Inserisci il nome utente di chi ha già un account. L'invito resta disponibile nell'account per 7 giorni. Un avviso sarà inviato all'e-mail verificata e tramite push sui dispositivi abilitati."],
  username: ["Nome de usuário", "Username", "Nombre de usuario", "Nom d'utilisateur", "Nome utente"],
  invite: ["Convidar", "Invite", "Invitar", "Inviter", "Invita"],
  inviting: ["Enviando…", "Sending…", "Enviando…", "Envoi…", "Invio…"],
  state_draft: ["Em preparação", "Being prepared", "En preparación", "En préparation", "In preparazione"],
  state_ready: ["Disponível para convidar", "Ready to invite", "Disponible para invitar", "Prêt à inviter", "Pronto per invitare"],
  state_pending: ["Convite pendente", "Invitation pending", "Invitación pendiente", "Invitation en attente", "Invito in sospeso"],
  state_active: ["Acesso ativo", "Access active", "Acceso activo", "Accès actif", "Accesso attivo"],
  state_revoked: ["Acesso revogado", "Access revoked", "Acceso revocado", "Accès révoqué", "Accesso revocato"],
  state_ended: ["Acesso encerrado", "Access ended", "Acceso finalizado", "Accès terminé", "Accesso terminato"],
  guest: ["Convidado", "Guest", "Invitado", "Invité", "Ospite"],
  expires: ["Convite expira em {date}", "Invitation expires {date}", "La invitación vence el {date}", "L'invitation expire le {date}", "L'invito scade il {date}"],
  until: ["Acesso até {date}", "Access until {date}", "Acceso hasta {date}", "Accès jusqu'au {date}", "Accesso fino al {date}"],
  revoke: ["Revogar acesso", "Revoke access", "Revocar acceso", "Révoquer l'accès", "Revoca accesso"],
  revoke_title: ["Revogar o acesso do convidado?", "Revoke the guest's access?", "¿Revocar el acceso del invitado?", "Révoquer l'accès de l'invité ?", "Revocare l'accesso dell'ospite?"],
  revoke_body: ["O acesso do convidado termina agora e o benefício volta a ficar disponível para um novo convite. Nenhum crédito é reposto, e saldos e histórico pessoais não são alterados.", "The guest loses access now and the benefit becomes available for a new invitation. No credits are replaced, and personal balances and history are untouched.", "El invitado pierde el acceso ahora y el beneficio queda disponible para una nueva invitación. No se reponen créditos y los saldos e historial personales no cambian.", "L'invité perd l'accès immédiatement et l'avantage redevient disponible pour une nouvelle invitation. Aucun crédit n'est restitué et les soldes et historiques personnels restent intacts.", "L'ospite perde subito l'accesso e il beneficio torna disponibile per un nuovo invito. Nessun credito viene ripristinato e saldi e storico personali non cambiano."],
  cancel_invite: ["Cancelar convite", "Cancel invitation", "Cancelar invitación", "Annuler l'invitation", "Annulla invito"],
  confirm: ["Confirmar", "Confirm", "Confirmar", "Confirmer", "Conferma"],
  cancel: ["Voltar", "Back", "Volver", "Retour", "Indietro"],
  incoming_title: ["Convite recebido", "Invitation received", "Invitación recibida", "Invitation reçue", "Invito ricevuto"],
  incoming_body: ["@{user} convidou você para usar o plano Enterprise dele(a).", "@{user} invited you to use their Enterprise plan.", "@{user} le invitó a usar su plan Enterprise.", "@{user} vous invite à utiliser son forfait Enterprise.", "@{user} ti invita a usare il suo piano Enterprise."],
  accept: ["Aceitar", "Accept", "Aceptar", "Accepter", "Accetta"],
  decline: ["Recusar", "Decline", "Rechazar", "Refuser", "Rifiuta"],
  shared_title: ["Plano compartilhado por @{user}", "Plan shared by @{user}", "Plan compartido por @{user}", "Forfait partagé par @{user}", "Piano condiviso da @{user}"],
  shared_body: ["Você usa os recursos do plano Enterprise de @{user}. Seu plano pessoal e sua conta continuam os mesmos.", "You use the Enterprise plan features of @{user}. Your personal plan and account stay the same.", "Usted usa los recursos del plan Enterprise de @{user}. Su plan personal y su cuenta no cambian.", "Vous utilisez les fonctions du forfait Enterprise de @{user}. Votre forfait personnel et votre compte restent inchangés.", "Usi le funzioni del piano Enterprise di @{user}. Il tuo piano personale e il tuo account restano invariati."],
  leave: ["Sair do plano compartilhado", "Leave shared plan", "Salir del plan compartido", "Quitter le forfait partagé", "Esci dal piano condiviso"],
  leave_title: ["Sair do plano compartilhado?", "Leave the shared plan?", "¿Salir del plan compartido?", "Quitter le forfait partagé ?", "Uscire dal piano condiviso?"],
  leave_body: ["Você perde o acesso compartilhado agora. Seus saldos e histórico pessoais não são alterados e o titular poderá convidar outra pessoa.", "You lose shared access now. Your personal balances and history are untouched and the owner can invite someone else.", "Perderá el acceso compartido ahora. Sus saldos e historial personales no cambian y el titular podrá invitar a otra persona.", "Vous perdez l'accès partagé immédiatement. Vos soldes et historiques personnels restent intacts et le titulaire pourra inviter une autre personne.", "Perdi subito l'accesso condiviso. Saldi e storico personali non cambiano e il titolare potrà invitare un'altra persona."],
  loading: ["Carregando…", "Loading…", "Cargando…", "Chargement…", "Caricamento…"],
  unavailable: ["Não foi possível verificar este benefício agora. Nenhuma alteração foi feita no seu acesso.", "We could not check this benefit right now. Your access was not changed.", "No pudimos verificar este beneficio ahora. Su acceso no cambió.", "Impossible de vérifier cet avantage pour le moment. Votre accès n'a pas été modifié.", "Impossibile verificare questo beneficio ora. Il tuo accesso non è cambiato."],
  retry: ["Tentar novamente", "Try again", "Intentar de nuevo", "Réessayer", "Riprova"],
  retry_op: ["A conexão falhou. Tentar de novo a mesma operação com segurança", "The connection failed. Safely retry the same operation", "La conexión falló. Reintentar la misma operación con seguridad", "La connexion a échoué. Relancer la même opération en toute sécurité", "Connessione non riuscita. Riprova la stessa operazione in sicurezza"],
  conflict: ["Este acordo mudou desde que você abriu a tela. Recarregue e revise antes de continuar.", "This agreement changed since you opened the screen. Reload and review before continuing.", "Este acuerdo cambió desde que abrió la pantalla. Recargue y revise antes de continuar.", "Cet accord a changé depuis l'ouverture de l'écran. Rechargez et vérifiez avant de continuer.", "Questo accordo è cambiato da quando hai aperto la schermata. Ricarica e verifica prima di continuare."],
  reload: ["Recarregar", "Reload", "Recargar", "Recharger", "Ricarica"],
  denied: ["Você não tem permissão para esta ação.", "You do not have permission for this action.", "No tiene permiso para esta acción.", "Vous n'avez pas l'autorisation pour cette action.", "Non hai il permesso per questa azione."],
  not_found: ["Convite ou acordo não encontrado. Recarregue a página.", "Invitation or agreement not found. Reload the page.", "Invitación o acuerdo no encontrado. Recargue la página.", "Invitation ou accord introuvable. Rechargez la page.", "Invito o accordo non trovato. Ricarica la pagina."],
  guest_unavailable: ["Esse usuário não pode receber o convite. Confira o nome de usuário.", "That user cannot receive the invitation. Check the username.", "Ese usuario no puede recibir la invitación. Revise el nombre de usuario.", "Cet utilisateur ne peut pas recevoir l'invitation. Vérifiez le nom d'utilisateur.", "Questo utente non può ricevere l'invito. Controlla il nome utente."],
  done_invite: ["Convite criado. Ele aparece na página de assinatura do convidado.", "Invitation created. It appears on the guest's subscription page.", "Invitación creada. Aparece en la página de suscripción del invitado.", "Invitation créée. Elle apparaît sur la page d'abonnement de l'invité.", "Invito creato. Compare nella pagina abbonamento dell'ospite."],
  done: ["Pronto. Dados atualizados.", "Done. Data refreshed.", "Listo. Datos actualizados.", "Terminé. Données actualisées.", "Fatto. Dati aggiornati."],
  wallet_company: ["Empresa", "Company", "Empresa", "Entreprise", "Azienda"],
  wallet_shared: ["Plano compartilhado", "Shared plan", "Plan compartido", "Forfait partagé", "Piano condiviso"],
  wallet_unavailable: ["Carteira compartilhada indisponível", "Shared wallet unavailable", "Billetera compartida no disponible", "Portefeuille partagé indisponible", "Portafoglio condiviso non disponibile"],
  adm_title: ["Convidado individual (Enterprise)", "Individual guest (Enterprise)", "Invitado individual (Enterprise)", "Invité individuel (Enterprise)", "Ospite individuale (Enterprise)"],
  adm_program: ["Programa", "Program", "Programa", "Programme", "Programma"],
  adm_on: ["Liberado", "Enabled", "Habilitado", "Activé", "Abilitato"],
  adm_off: ["Não liberado", "Not enabled", "No habilitado", "Non activé", "Non abilitato"],
  adm_opened: ["Liberado em {date}", "Enabled on {date}", "Habilitado el {date}", "Activé le {date}", "Abilitato il {date}"],
  adm_enable: ["Liberar programa", "Enable program", "Habilitar programa", "Activer le programme", "Abilita programma"],
  adm_disable: ["Suspender programa", "Suspend program", "Suspender programa", "Suspendre le programme", "Sospendi programma"],
  adm_enable_confirm: ["Liberar o benefício de convidado para novas autorizações?", "Enable the guest benefit for new authorizations?", "¿Habilitar el beneficio de invitado para nuevas autorizaciones?", "Activer l'avantage invité pour de nouvelles autorisations ?", "Abilitare il beneficio ospite per nuove autorizzazioni?"],
  adm_disable_confirm: ["Suspender o programa? Novas autorizações ficam bloqueadas.", "Suspend the program? New authorizations will be blocked.", "¿Suspender el programa? Se bloquearán nuevas autorizaciones.", "Suspendre le programme ? Les nouvelles autorisations seront bloquées.", "Sospendere il programma? Le nuove autorizzazioni saranno bloccate."],
  adm_source: ["Origem da elegibilidade", "Eligibility source", "Origen de la elegibilidad", "Source d'éligibilité", "Origine dell'idoneità"],
  adm_src_new: ["Nova contratação individual", "New individual subscription", "Nueva contratación individual", "Nouvel abonnement individuel", "Nuovo abbonamento individuale"],
  adm_src_courtesy: ["Cortesia autorizada explicitamente", "Explicitly authorized courtesy", "Cortesía autorizada explícitamente", "Courtoisie explicitement autorisée", "Cortesia autorizzata esplicitamente"],
  adm_ref: ["Referência interna", "Internal reference", "Referencia interna", "Référence interne", "Riferimento interno"],
  adm_ref_hint: ["Referência de negócio interna. Nunca informe senhas ou credenciais.", "Internal business reference. Never enter passwords or credentials.", "Referencia comercial interna. Nunca ingrese contraseñas ni credenciales.", "Référence commerciale interne. Ne saisissez jamais de mots de passe ni d'identifiants.", "Riferimento commerciale interno. Non inserire mai password o credenziali."],
  adm_authorize: ["Autorizar convidado", "Authorize guest benefit", "Autorizar invitado", "Autoriser l'invité", "Autorizza ospite"],
  adm_authorize_confirm: ["Autorizar este usuário a convidar uma pessoa?", "Authorize this user to invite one person?", "¿Autorizar a este usuario a invitar a una persona?", "Autoriser cet utilisateur à inviter une personne ?", "Autorizzare questo utente a invitare una persona?"],
  adm_authorized: ["Autorização registrada.", "Authorization recorded.", "Autorización registrada.", "Autorisation enregistrée.", "Autorizzazione registrata."],
  adm_needs_program: ["Libere o programa antes de autorizar.", "Enable the program before authorizing.", "Habilite el programa antes de autorizar.", "Activez le programme avant d'autoriser.", "Abilita il programma prima di autorizzare."],
  adm_error: ["Não foi possível concluir. Verifique e tente novamente.", "Could not complete. Check and try again.", "No se pudo completar. Revise e intente de nuevo.", "Impossible de terminer. Vérifiez et réessayez.", "Impossibile completare. Controlla e riprova."],
  reveal_blocked: ["A carteira compartilhada escolhida não pôde ser validada, então a revelação foi bloqueada para não usar a conta errada.", "The selected shared wallet could not be validated, so the reveal was blocked to avoid using the wrong account.", "No se pudo validar la billetera compartida elegida, por eso se bloqueó la revelación para no usar la cuenta equivocada.", "Le portefeuille partagé choisi n'a pas pu être validé ; la révélation a été bloquée pour ne pas utiliser le mauvais compte.", "Il portafoglio condiviso scelto non è stato convalidato, quindi la rivelazione è stata bloccata per non usare l'account sbagliato."],
  reveal_use_personal: ["Usar minha carteira pessoal", "Use my personal wallet", "Usar mi billetera personal", "Utiliser mon portefeuille personnel", "Usa il mio portafoglio personale"],
  reveal_confirm: ["OK: usar a carteira pessoal. Cancelar: manter a seleção e tentar de novo.", "OK: use the personal wallet. Cancel: keep the selection and try again.", "Aceptar: usar la billetera personal. Cancelar: mantener la selección y reintentar.", "OK : utiliser le portefeuille personnel. Annuler : conserver la sélection et réessayer.", "OK: usa il portafoglio personale. Annulla: mantieni la selezione e riprova."],
  adm_conflict: ["O estado mudou em outro lugar. Recarregue e revise.", "The state changed elsewhere. Reload and review.", "El estado cambió en otro lugar. Recargue y revise.", "L'état a changé ailleurs. Rechargez et vérifiez.", "Lo stato è cambiato altrove. Ricarica e verifica."],
};
type Vars = Record<string, string | number>;
function idx(lang: string | undefined): number {
  const l = (lang ?? "pt").toLowerCase();
  if (l.startsWith("en")) return 1;
  if (l.startsWith("es")) return 2;
  if (l.startsWith("fr")) return 3;
  if (l.startsWith("it")) return 4;
  return 0;
}
export function guestText(lang: string | undefined, key: string, vars?: Vars): string {
  const row = ROWS[key];
  if (!row) return key;
  let s = row[idx(lang)];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}
export function guestDate(lang: string | undefined, iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const loc = ["pt-BR", "en", "es", "fr", "it"][idx(lang)];
  return d.toLocaleDateString(loc);
}
