import { useId, useState } from "react";
import { Pencil, Loader2 } from "lucide-react";
import { useRenameMarketAiSession } from "@workspace/api-client-react";
import { useAuth } from "@/context/AuthContext";

interface Props {
  item: { id: string; title: string };
  subtitle: string;
  selected: boolean;
  onOpen: () => void;
  onSaved: (id: string, title: string) => void;
}

/** Separate buttons keep the pencil from also opening the conversation. */
export function MarketAiHistoryRow({ item, subtitle, selected, onOpen, onSaved }: Props) {
  const { session } = useAuth();
  const inputId = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.title);
  const [error, setError] = useState("");
  const mutation = useRenameMarketAiSession({
    request: { headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {} },
  });
  const cancel = () => { if (!mutation.isPending) { setEditing(false); setError(""); } };
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (mutation.isPending || !draft.trim()) return;
    setError("");
    try {
      const saved = await mutation.mutateAsync({ id: item.id, data: { title: draft.trim() } });
      onSaved(saved.id, saved.title);
      setEditing(false);
    } catch { setError("Não foi possível confirmar o novo nome. Tente novamente."); }
  }
  if (editing) return (
    <form onSubmit={save} className="m-2 rounded-lg border bg-white p-2" aria-label="Renomear conversa">
      <label className="mb-1 block text-xs font-semibold" htmlFor={inputId}>Nome da conversa</label>
      <input id={inputId} autoFocus value={draft} maxLength={120} disabled={mutation.isPending}
        onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Escape") cancel(); }}
        className="w-full rounded border p-2 text-sm" />
      <div className="mt-2 flex gap-2">
        <button type="submit" disabled={mutation.isPending || !draft.trim()} className="rounded bg-[#0d1b2a] px-3 py-2 text-xs text-white disabled:opacity-50">
          {mutation.isPending ? <span className="flex items-center gap-1"><Loader2 size={12} className="animate-spin" />Salvando…</span> : "Salvar"}
        </button>
        <button type="button" disabled={mutation.isPending} onClick={cancel} className="rounded border px-3 py-2 text-xs">Cancelar</button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </form>
  );
  return (
    <div className={`flex items-center ${selected ? "bg-amber-50" : "hover:bg-black/5"}`}>
      <button type="button" onClick={onOpen} title={item.title} className="min-w-0 flex-1 px-3 py-2 text-left">
        <div className="truncate text-xs font-semibold" style={{ color: selected ? "#c9a84c" : "#1a1a14" }}>{item.title}</div>
        <div className="mt-0.5 text-[11px] text-[#8a8a7a]">{subtitle}</div>
      </button>
      <button type="button" onClick={() => { setDraft(item.title); setError(""); setEditing(true); }}
        aria-label={`Renomear conversa: ${item.title}`} title="Renomear conversa"
        className="mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded hover:bg-black/5">
        <Pencil size={15} />
      </button>
    </div>
  );
}
