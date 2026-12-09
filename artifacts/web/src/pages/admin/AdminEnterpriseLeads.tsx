import React, { useCallback, useEffect, useState } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { useAuth } from "@/context/AuthContext";
import i18n from "@/i18n";
import { fmtDate } from "@/lib/formatLocale";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const AVATAR_COLORS = ["#0d1b2a", "#1e3a5f", "#7c3aed", "#e11d48", "#059669", "#374151"];

interface EnterpriseLead {
  id: string;
  full_name: string;
  company: string;
  cnpj: string;
  email: string;
  phone: string;
  preferred_contact: "email" | "phone" | "whatsapp";
  seats: number;
  interest_message: string;
  status: string;
  internal_notes: string | null;
  created_at: string;
}

const STATUS_LABELS: Record<string, string> = {
  new: "Novo",
  contacted: "Contatado",
  qualified: "Qualificado",
  converted: "Convertido",
  closed: "Encerrado",
};

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  new: { bg: "#fef3c7", text: "#b45309" },
  contacted: { bg: "#dbeafe", text: "#1d4ed8" },
  qualified: { bg: "#ede9fe", text: "#6d28d9" },
  converted: { bg: "#dcfce7", text: "#15803d" },
  closed: { bg: "#fee2e2", text: "#b91c1c" },
};

function formatDate(iso: string): string {
  try {
    return fmtDate(iso, {}, i18n.language);
  } catch {
    return iso;
  }
}

function getInitial(name: string | null, email: string | null): string {
  return (name ?? email ?? "?").charAt(0).toUpperCase();
}

export default function AdminEnterpriseLeads() {
  const { session } = useAuth();
  const [leads, setLeads] = useState<EnterpriseLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  
  const [selectedLead, setSelectedLead] = useState<EnterpriseLead | null>(null);
  const [editStatus, setEditStatus] = useState<string>("new");
  const [editNotes, setEditNotes] = useState<string>("");
  const [saving, setSaving] = useState(false);

  const fetchLeads = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setError(null);
    try {
      const url = new URL("/api/admin/enterprise-leads", window.location.origin);
      if (statusFilter !== "all") {
        url.searchParams.set("status", statusFilter);
      }
      const res = await fetch(url.toString(), {
        headers: {
          "Authorization": `Bearer ${session.access_token}`,
          "Content-Type": "application/json"
        }
      });
      if (!res.ok) {
        throw new Error(`Erro ao buscar leads: ${res.status}`);
      }
      const data = await res.json();
       setLeads(Array.isArray(data.leads) ? data.leads : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro desconhecido");
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, statusFilter]);

  useEffect(() => {
    void fetchLeads();
  }, [fetchLeads]);

  const filtered = leads.filter((l) => {
    if (!search.trim()) return true;
    const s = search.toLowerCase();
    return (
       l.full_name.toLowerCase().includes(s) ||
       l.company.toLowerCase().includes(s) ||
       l.email.toLowerCase().includes(s)
    );
  });

  const handleSelectLead = (lead: EnterpriseLead, isSel: boolean) => {
    if (isSel) {
      setSelectedLead(null);
    } else {
      setSelectedLead(lead);
       setEditStatus(lead.status ?? "new");
      setEditNotes(lead.internal_notes ?? "");
    }
  };

  const handleSave = async (lead: EnterpriseLead) => {
    if (!session?.access_token) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/enterprise-leads/${lead.id}`, {
        method: "PATCH",
        headers: {
          "Authorization": `Bearer ${session.access_token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          status: editStatus,
           internalNotes: editNotes
        })
      });
      if (!res.ok) {
        throw new Error(`Erro ao atualizar: ${res.status}`);
      }
       const updated = await res.json() as { lead: EnterpriseLead };
      
       setLeads((prev) => prev.map((l) => l.id === lead.id ? updated.lead : l));
       setSelectedLead((prev) => prev?.id === lead.id ? updated.lead : prev);
      alert("Lead atualizado com sucesso!");
    } catch (e) {
      alert(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  };

  const getCleanPhone = (p: string | null) => {
    if (!p) return "";
    return p.replace(/\D/g, "");
  };

  return (
    <AdminShell>
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "24px 16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24, flexWrap: "wrap", gap: 16 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: "0 0 4px" }}>Leads Enterprise</h1>
            <p style={{ fontSize: 14, color: "#8a93a2", margin: 0 }}>Gerencie o interesse e prospecção de contas B2B</p>
          </div>
          <button
            onClick={() => fetchLeads()}
            style={{ padding: "8px 16px", backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600, color: NAVY }}
          >
            ↻ Atualizar
          </button>
        </div>

        <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
          <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
            <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#aaa" }}>🔍</span>
            <input aria-label="Buscar por nome, empresa ou email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, empresa ou email..."
              style={{ width: "100%", padding: "11px 12px 11px 36px", border: "1px solid #e8eaed", borderRadius: 10, fontSize: 14, outline: "none", backgroundColor: "#fff", boxSizing: "border-box" }}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: "11px 16px", border: "1px solid #e8eaed", borderRadius: 10, fontSize: 14, outline: "none", backgroundColor: "#fff", cursor: "pointer", minWidth: 140 }}
          >
            <option value="all">Todos os Status</option>
            <option value="new">Novos</option>
            <option value="contacted">Contatado</option>
            <option value="qualified">Qualificado</option>
            <option value="converted">Convertido</option>
            <option value="closed">Encerrado</option>
          </select>
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: 80 }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div>
            <p style={{ color: "#aaa" }}>Carregando leads...</p>
          </div>
        ) : error ? (
          <div style={{ textAlign: "center", padding: 60, backgroundColor: "#fff", borderRadius: 14, border: "1px solid #e8eaed" }}>
            <p style={{ color: "#dc2626" }}>{error}</p>
            <button onClick={() => fetchLeads()} style={{ marginTop: 12, padding: "8px 24px", backgroundColor: GOLD, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontWeight: 700 }}>Tentar novamente</button>
          </div>
        ) : (
          <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 14, overflow: "hidden" }}>
            {filtered.length === 0 ? (
              <div style={{ padding: 40, textAlign: "center", color: "#aaa" }}>Nenhum lead encontrado.</div>
            ) : (
              filtered.map((lead, idx) => {
                const isSel = selectedLead?.id === lead.id;
                 const initial = getInitial(lead.full_name, lead.email);
                const sLabel = STATUS_LABELS[lead.status] || lead.status;
                const sColor = STATUS_COLORS[lead.status] || { bg: "#f3f4f6", text: "#374151" };
                
                return (
                  <div key={lead.id}>
                    <div
                      onClick={() => handleSelectLead(lead, isSel)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "14px 18px",
                        cursor: "pointer",
                        borderBottom: !isSel && idx < filtered.length - 1 ? "1px solid #e8eaed" : "none",
                        backgroundColor: isSel ? `${GOLD}08` : "transparent",
                        transition: "background 0.15s",
                      }}
                    >
                      <div style={{ width: 38, height: 38, borderRadius: "50%", flexShrink: 0, backgroundColor: AVATAR_COLORS[idx % AVATAR_COLORS.length], display: "flex", alignItems: "center", justifyContent: "center", color: GOLD, fontSize: 14, fontWeight: 800 }}>
                        {initial}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                           <span style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>{lead.company || lead.full_name}</span>
                          <span style={{ fontSize: 10, fontWeight: 700, backgroundColor: sColor.bg, color: sColor.text, padding: "2px 8px", borderRadius: 6 }}>
                            {sLabel.toUpperCase()}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: "#8a93a2", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                           {lead.full_name} · {lead.email} · {formatDate(lead.created_at)}
                        </div>
                      </div>
                      <span style={{ color: "#aaa", fontSize: 18 }}>{isSel ? "▾" : "›"}</span>
                    </div>

                    {isSel && (
                      <div style={{ backgroundColor: "#fafbfc", borderBottom: idx < filtered.length - 1 ? "1px solid #e8eaed" : "none", padding: "20px 18px", display: "flex", flexDirection: "column", gap: 18 }}>
                        
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "#8a93a2", textTransform: "uppercase", marginBottom: 4 }}>Contato</div>
                             <div style={{ fontSize: 14, color: NAVY, fontWeight: 600 }}>{lead.full_name}</div>
                             <div style={{ fontSize: 13, color: NAVY }}><a href={`mailto:${lead.email}`} style={{ color: "#2563eb", textDecoration: "none" }}>{lead.email}</a></div>
                             <div style={{ fontSize: 13, color: NAVY }}><a href={`tel:${lead.phone}`} style={{ color: "#2563eb", textDecoration: "none" }}>{lead.phone}</a></div>
                            {lead.phone && (
                              <div style={{ marginTop: 6 }}>
                                <a href={`https://wa.me/${getCleanPhone(lead.phone)}`} target="_blank" rel="noreferrer" style={{ fontSize: 12, backgroundColor: "#25d366", color: "#fff", padding: "4px 10px", borderRadius: 4, textDecoration: "none", fontWeight: 600 }}>
                                  Mensagem WhatsApp
                                </a>
                              </div>
                            )}
                          </div>
                          
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "#8a93a2", textTransform: "uppercase", marginBottom: 4 }}>Empresa & Perfil</div>
                             <div style={{ fontSize: 14, color: NAVY, fontWeight: 600 }}>{lead.company}</div>
                             <div style={{ fontSize: 13, color: NAVY }}>CNPJ: {lead.cnpj}</div>
                             <div style={{ fontSize: 13, color: NAVY }}>Quantidade de usuários: {lead.seats}</div>
                             <div style={{ fontSize: 13, color: NAVY }}>Contato preferido: {lead.preferred_contact}</div>
                          </div>
                        </div>

                        <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 10, padding: 16 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: "#8a93a2", textTransform: "uppercase", marginBottom: 8 }}>Mensagem de Interesse</div>
                          <div style={{ fontSize: 14, color: NAVY, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                             {lead.interest_message}
                          </div>
                        </div>

                        <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 12, padding: 16 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, marginBottom: 16 }}>Gestão do Lead</div>
                          
                          <div style={{ marginBottom: 16 }}>
                            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#555", marginBottom: 6 }}>Status</label>
                            <select
                              value={editStatus}
                              onChange={(e) => setEditStatus(e.target.value)}
                              style={{ width: "100%", maxWidth: 300, padding: "9px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 14, outline: "none", cursor: "pointer", backgroundColor: "#fff" }}
                            >
                               <option value="new">Novo</option>
                              <option value="contacted">Contatado</option>
                               <option value="qualified">Qualificado</option>
                               <option value="converted">Convertido</option>
                               <option value="closed">Encerrado</option>
                            </select>
                          </div>

                          <div style={{ marginBottom: 16 }}>
                            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#555", marginBottom: 6 }}>Anotações Internas</label>
                            <textarea aria-label="Adicione notas sobre as ligações, propostas, próximos passos..."
                              value={editNotes}
                              onChange={(e) => setEditNotes(e.target.value)}
                              placeholder="Adicione notas sobre as ligações, propostas, próximos passos..."
                              style={{ width: "100%", padding: "10px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 14, outline: "none", resize: "vertical", minHeight: 80, boxSizing: "border-box", fontFamily: "inherit" }}
                            />
                          </div>

                          <div style={{ display: "flex", justifyContent: "flex-end" }}>
                            <button
                              onClick={() => handleSave(lead)}
                              disabled={saving}
                              style={{ padding: "8px 24px", backgroundColor: GOLD, color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1 }}
                            >
                              {saving ? "Salvando..." : "Salvar Alterações"}
                            </button>
                          </div>
                        </div>

                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </AdminShell>
  );
}
