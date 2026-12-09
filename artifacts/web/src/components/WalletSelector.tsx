import React from "react";
import { useTranslation } from "react-i18next";
import { corporateText } from "@/i18n/corporateText";
import { guestText } from "@/i18n/guestText";
import type { CompanyWalletsOptions } from "@/hooks/useCompanyWallets";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";
const WHITE  = "#ffffff";

export interface WalletSelectorProps {
  options: CompanyWalletsOptions | null;
  selectedWalletId: string | null;
  onSelect: (id: string | null) => void;
  loading?: boolean;
  disabled?: boolean;
}

export function WalletSelector({ options, selectedWalletId, onSelect, loading, disabled }: WalletSelectorProps) {
  const { i18n } = useTranslation();
  const label = (w: { kind?: string; company_name: string }) =>
    w.kind === "individual_guest" ? guestText(i18n.language, "wallet_shared")
      : w.kind === "corporate" ? `${corporateText(i18n.language, "wallet")}: ${w.company_name}` : w.company_name;
  if (loading) {
    return <div style={{ fontSize: 13, color: MUTED }}>Carregando carteiras...</div>;
  }

  const spendableWallets = options?.wallets.filter(w => w.can_spend) || [];
  const selectedWalletIsAvailable = spendableWallets.some(wallet => wallet.company_id === selectedWalletId);

  if (spendableWallets.length === 0) {
    return null;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
      <label htmlFor="wallet-selector" style={{ fontSize: 13, fontWeight: 700, color: NAVY }}>
        Usar créditos de:
      </label>
      <select
        id="wallet-selector"
        value={selectedWalletId || "personal"}
        onChange={(e) => {
          const val = e.target.value;
          onSelect(val === "personal" ? null : val);
        }}
        disabled={disabled}
        style={{
          padding: "8px 12px",
          borderRadius: 8,
          border: `1.5px solid ${BORDER}`,
          fontSize: 13,
          fontFamily: "inherit",
          backgroundColor: WHITE,
          color: NAVY,
          outline: "none",
          cursor: disabled ? "default" : "pointer",
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <option value="personal">
          Pessoal ({options?.personal?.credits_remaining ?? 0} créditos)
        </option>
        {selectedWalletId && !selectedWalletIsAvailable && (
          <option value={selectedWalletId} disabled>
            {guestText(i18n.language, "wallet_unavailable")}
          </option>
        )}
        {spendableWallets.map(w => (
          <option key={w.company_id} value={w.company_id}>
            {label(w)} ({w.credits_remaining} créditos)
          </option>
        ))}
      </select>
    </div>
  );
}
