import React, { useState } from "react";
import { useCompanyWallets } from "@/hooks/useCompanyWallets";
import { getCachedSession } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";
const WHITE  = "#ffffff";
const RED    = "#dc3545";

export function CompanyWalletTab({ companyId }: { companyId: string }) {
  const { user } = useAuth();
  const { options, refreshWallets, loading: walletsLoading } = useCompanyWallets(user?.id);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wallet = options?.wallets.find(w => w.company_id === companyId);
  const enabled = wallet?.enabled ?? false;

  const handleToggle = async () => {
    if (!wallet) return;
    setSaving(true);
    setError(null);
    try {
      const session = await getCachedSession();
      if (!session?.access_token) throw new Error("Sessão expirada");

      const apiBase = (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;
      const res = await fetch(`${apiBase}/company-wallets/${companyId}/sharing`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ enabled: !enabled })
      });

      if (!res.ok) {
        throw new Error("Não foi possível alterar a configuração de compartilhamento.");
      }

      await refreshWallets();
    } catch (err: any) {
      setError(err.message || "Erro desconhecido");
    } finally {
      setSaving(false);
    }
  };

  if (walletsLoading) {
    return <div style={{ textAlign: "center", padding: 48, color: MUTED }}>Carregando...</div>;
  }

  if (!wallet) {
    return (
      <div style={{ textAlign: "center", padding: 48, color: MUTED }}>
        A carteira desta empresa não foi encontrada ou você não é o proprietário.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ backgroundColor: WHITE, borderRadius: 14, border: `1px solid ${BORDER}`, padding: 24 }}>
        <h3 style={{ fontSize: 16, fontWeight: 800, color: NAVY, margin: "0 0 8px" }}>
          Compartilhamento de Créditos de IA
        </h3>
        <p style={{ fontSize: 14, color: MUTED, margin: "0 0 24px", lineHeight: 1.5 }}>
          Permita que os membros da sua equipe utilizem os créditos de IA (Mercado AI, Consultas no Wine Hub) da empresa em vez de consumirem seus próprios créditos pessoais. 
          Quando ativado, os membros verão a opção de escolher a carteira da empresa antes de realizar uma ação que consuma créditos.
        </p>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", backgroundColor: "#f9f9f9", borderRadius: 12, border: `1px solid ${BORDER}`, marginBottom: 20 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: NAVY, marginBottom: 4 }}>
              Status do Compartilhamento
            </div>
            <div style={{ fontSize: 13, color: enabled ? "#2ecc71" : MUTED, fontWeight: 600 }}>
              {enabled ? "Ativado - Membros podem usar créditos da empresa" : "Desativado - Apenas você pode usar"}
            </div>
          </div>
          <button
            onClick={handleToggle}
            disabled={saving}
            style={{
              padding: "10px 20px",
              borderRadius: 8,
              border: enabled ? `1px solid #fca5a5` : `1px solid ${GOLD}`,
              backgroundColor: enabled ? "#fef2f2" : GOLD,
              color: enabled ? RED : NAVY,
              fontWeight: 700,
              fontSize: 13,
              cursor: saving ? "default" : "pointer",
              opacity: saving ? 0.6 : 1,
              transition: "all 0.2s"
            }}
          >
            {saving ? "Alterando..." : enabled ? "Desativar" : "Ativar Compartilhamento"}
          </button>
        </div>

        {error && (
          <div style={{ padding: "12px 16px", backgroundColor: "#fff5f5", border: "1px solid #fcc", borderRadius: 8, color: RED, fontSize: 13, fontWeight: 600, marginBottom: 20 }}>
            {error}
          </div>
        )}

        <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 20 }}>
          <h4 style={{ fontSize: 14, fontWeight: 700, color: NAVY, margin: "0 0 12px" }}>Saldo da Empresa</h4>
          <div style={{ display: "flex", gap: 24 }}>
            <div>
              <div style={{ fontSize: 24, fontWeight: 800, color: GOLD }}>{wallet.credits_remaining}</div>
              <div style={{ fontSize: 12, color: MUTED }}>Créditos Disponíveis</div>
            </div>
            <div>
              <div style={{ fontSize: 24, fontWeight: 800, color: NAVY }}>{wallet.credits_total}</div>
              <div style={{ fontSize: 12, color: MUTED }}>Créditos Totais</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
