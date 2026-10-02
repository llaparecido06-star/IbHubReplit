import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteCompanyPage, type CompanyPageDeletionAccess } from "@/services/companyPageDeletion";

const copy = {
  pt: {
    action: "Excluir página",
    title: "Excluir página da empresa?",
    intro: "Esta ação é permanente e não pode ser desfeita. A exclusão removerá a página e os vínculos associados ao portfólio, produtos, membros e seguidores.",
    survive: "Publicações, eventos e mensagens que você já criou podem permanecer sem a página da empresa.",
    subscription: "Sua conta pessoal e sua assinatura pessoal permanecem. Excluir a página NÃO cancela sua assinatura.",
    files: "Arquivos podem ser compartilhados com outros conteúdos e não serão removidos indiscriminadamente.",
    prompt: "Para confirmar, digite exatamente o nome da empresa:",
    cancel: "Cancelar",
    confirm: "Excluir permanentemente",
    pending: "Excluindo…",
    mismatch: "Digite o nome da empresa exatamente como aparece acima.",
  },
  en: {
    action: "Delete page",
    title: "Delete this company page?",
    intro: "This action is permanent and cannot be undone. Deletion removes the page and its portfolio, product, member, and follower links.",
    survive: "Posts, events, and messages you already authored may remain without the company page.",
    subscription: "Your personal account and personal subscription remain. Deleting the page DOES NOT cancel your subscription.",
    files: "Files may be shared with other content and will not be blindly removed.",
    prompt: "To confirm, type the exact company name:",
    cancel: "Cancel",
    confirm: "Delete permanently",
    pending: "Deleting…",
    mismatch: "Type the company name exactly as shown above.",
  },
  es: {
    action: "Eliminar página",
    title: "¿Eliminar la página de esta empresa?",
    intro: "Esta acción es permanente y no se puede deshacer. La eliminación quitará la página y los vínculos de portafolio, productos, miembros y seguidores.",
    survive: "Las publicaciones, eventos y mensajes que ya hayas creado pueden permanecer sin la página de la empresa.",
    subscription: "Tu cuenta personal y tu suscripción personal permanecen. Eliminar la página NO cancela tu suscripción.",
    files: "Los archivos pueden compartirse con otro contenido y no se eliminarán indiscriminadamente.",
    prompt: "Para confirmar, escribe exactamente el nombre de la empresa:",
    cancel: "Cancelar",
    confirm: "Eliminar permanentemente",
    pending: "Eliminando…",
    mismatch: "Escribe el nombre de la empresa exactamente como aparece arriba.",
  },
  fr: {
    action: "Supprimer la page",
    title: "Supprimer la page de cette entreprise ?",
    intro: "Cette action est définitive et irréversible. La suppression retire la page ainsi que les liens vers le portfolio, les produits, les membres et les abonnés.",
    survive: "Les publications, événements et messages déjà créés peuvent subsister sans la page de l’entreprise.",
    subscription: "Votre compte personnel et votre abonnement personnel sont conservés. La suppression de la page N’ANNULE PAS votre abonnement.",
    files: "Les fichiers peuvent être partagés avec d’autres contenus et ne seront pas supprimés sans vérification.",
    prompt: "Pour confirmer, saisissez exactement le nom de l’entreprise :",
    cancel: "Annuler",
    confirm: "Supprimer définitivement",
    pending: "Suppression…",
    mismatch: "Saisissez le nom de l’entreprise exactement comme affiché ci-dessus.",
  },
  it: {
    action: "Elimina pagina",
    title: "Eliminare la pagina di questa azienda?",
    intro: "Questa azione è permanente e non può essere annullata. L’eliminazione rimuove la pagina e i collegamenti a portfolio, prodotti, membri e follower.",
    survive: "I post, gli eventi e i messaggi già creati potrebbero rimanere senza la pagina aziendale.",
    subscription: "Il tuo account personale e il tuo abbonamento personale restano attivi. Eliminare la pagina NON annulla l’abbonamento.",
    files: "I file possono essere condivisi con altri contenuti e non verranno eliminati indiscriminatamente.",
    prompt: "Per confermare, digita esattamente il nome dell’azienda:",
    cancel: "Annulla",
    confirm: "Elimina definitivamente",
    pending: "Eliminazione…",
    mismatch: "Digita il nome dell’azienda esattamente come mostrato sopra.",
  },
} as const;

interface DeleteCompanyPageActionProps {
  companyId: string;
  companyName: string;
  access: CompanyPageDeletionAccess;
  onDeleted: () => void;
  triggerClassName?: string;
  stopPropagation?: boolean;
}

export function DeleteCompanyPageAction({
  companyId,
  companyName,
  access,
  onDeleted,
  triggerClassName,
  stopPropagation = false,
}: DeleteCompanyPageActionProps) {
  const { i18n } = useTranslation();
  const language = (i18n.language.toLowerCase().split(/[-_]/)[0] as keyof typeof copy);
  const text = copy[language] ?? copy.pt;
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [confirmAttempted, setConfirmAttempted] = useState(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (submitting.current) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      setConfirmation("");
      setError("");
      setConfirmAttempted(false);
    }
  };

  const handleDelete = async () => {
    if (submitting.current) return;
    setConfirmAttempted(true);
    if (confirmation !== companyName) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      await deleteCompanyPage(companyId, confirmation, access);
      setOpen(false);
      onDeleted();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete the company page.");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  };

  return (
    <span className="inline-flex" onClick={event => { if (stopPropagation) event.stopPropagation(); }}>
      <button
        type="button"
        data-testid={`button-delete-company-page-${companyId}`}
        onClick={event => {
          if (stopPropagation) event.stopPropagation();
          setOpen(true);
        }}
        className={triggerClassName ?? "inline-flex items-center gap-2 rounded-md border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"}
        aria-haspopup="dialog"
      >
        <Trash2 aria-hidden="true" size={16} />
        {text.action}
      </button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto" onEscapeKeyDown={event => pending && event.preventDefault()} onInteractOutside={event => pending && event.preventDefault()}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-700">
              <AlertTriangle aria-hidden="true" size={20} />
              {text.title}
            </DialogTitle>
            <DialogDescription>{text.intro}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm text-foreground">
            <p>{text.survive}</p>
            <p className="font-semibold">{text.subscription}</p>
            <p className="text-muted-foreground">{text.files}</p>
            <p>{text.prompt}</p>
            <p className="rounded-md bg-muted px-3 py-2 font-semibold" data-testid={`text-delete-company-name-${companyId}`}>{companyName}</p>
            <label className="sr-only" htmlFor={`delete-company-confirm-${companyId}`}>{text.prompt}</label>
            <input
              id={`delete-company-confirm-${companyId}`}
              data-testid={`input-delete-company-confirm-${companyId}`}
              autoComplete="off"
              value={confirmation}
              onChange={event => setConfirmation(event.target.value)}
              disabled={pending}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              aria-invalid={confirmAttempted && confirmation !== companyName}
              aria-describedby={confirmAttempted && confirmation !== companyName ? `delete-company-hint-${companyId}` : undefined}
            />
            {confirmAttempted && confirmation !== companyName && (
              <p id={`delete-company-hint-${companyId}`} className="text-sm text-destructive" role="status">{text.mismatch}</p>
            )}
            {error && <p className="text-sm text-destructive" role="alert" data-testid={`text-delete-company-error-${companyId}`}>{error}</p>}
          </div>
          <DialogFooter>
            <button
              type="button"
              data-testid={`button-cancel-delete-company-${companyId}`}
              onClick={() => handleOpenChange(false)}
              disabled={pending}
              className="rounded-md border border-input px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-60"
            >
              {text.cancel}
            </button>
            <button
              type="button"
              data-testid={`button-confirm-delete-company-${companyId}`}
              onClick={() => void handleDelete()}
              disabled={pending || confirmation !== companyName}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending && <Loader2 aria-hidden="true" size={16} className="animate-spin" />}
              {pending ? text.pending : text.confirm}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </span>
  );
}