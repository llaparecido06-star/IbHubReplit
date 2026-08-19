import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminShell } from "@/components/layout/AdminShell";
import { supabase } from "@/lib/supabase";
import {
  fetchMarketAiAdminSettings,
  setMarketAiGlobalAccess,
} from "@/services/adminApi";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";

interface FeatureFlag {
  key: string;
  labelKey: string;
  descKey: string;
  icon: string;
  iconBg: string;
  iconColor: string;
}

const FLAGS: FeatureFlag[] = [
  { key: "enquetes",   labelKey: "adm_flag_polls",       descKey: "adm_flag_polls_desc",       icon: "📊", iconBg: "#fef9ee", iconColor: GOLD },
  { key: "stories",    labelKey: "adm_flag_stories",     descKey: "adm_flag_stories_desc",     icon: "🎬", iconBg: "#fef9ee", iconColor: GOLD },
  { key: "manutencao", labelKey: "adm_flag_maintenance", descKey: "adm_flag_maintenance_desc", icon: "⚠️", iconBg: "#f3f4f6", iconColor: "#6b7280" },
];

export default function AdminConfiguracoes() {
  const { t } = useTranslation();
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [marketAiGlobal, setMarketAiGlobal] = useState(false);
  const [marketAiLoading, setMarketAiLoading] = useState(true);
  const [marketAiError, setMarketAiError] = useState<string | null>(null);

  const fetchFlags = async () => {
    setLoading(true);
    setLoadError(null);
    const keys = FLAGS.map((f) => f.key);
    const { data, error } = await supabase.from("feature_flags").select("key, enabled").in("key", keys);
    if (error) {
      setLoadError(t("adm_flags_load_error") + " " + error.message);
    } else if (data) {
      const map: Record<string, boolean> = {};
      for (const f of FLAGS) {
        const found = (data as Array<{ key: string; enabled: boolean }>).find((d) => d.key === f.key);
        map[f.key] = found ? found.enabled : false;
      }
      setFlags(map);
    }
    setLoading(false);
  };

  useEffect(() => { void fetchFlags(); }, []);

  useEffect(() => {
    fetchMarketAiAdminSettings()
      .then((settings) => setMarketAiGlobal(settings.global_enabled))
      .catch((err: unknown) => {
        setMarketAiError(err instanceof Error ? err.message : "Erro ao carregar a configuração");
      })
      .finally(() => setMarketAiLoading(false));
  }, []);

  const toggle = async (key: string) => {
    const newVal = !flags[key];
    setFlags((prev) => ({ ...prev, [key]: newVal }));
    setToggling(key);
    const { error } = await supabase.from("feature_flags").upsert(
      { key, enabled: newVal, updated_at: new Date().toISOString() },
      { onConflict: "key" }
    );
    if (error) {
      setFlags((prev) => ({ ...prev, [key]: !newVal }));
    }
    setToggling(null);
  };

  const toggleMarketAiGlobal = async () => {
    const newValue = !marketAiGlobal;
    if (newValue && !window.confirm(
      "Liberar a IA de Mercado para todos os usuários autenticados agora? Os créditos existentes continuarão sendo consumidos normalmente.",
    )) return;

    setToggling("market_ai_enabled");
    setMarketAiError(null);
    try {
      const settings = await setMarketAiGlobalAccess(newValue);
      setMarketAiGlobal(settings.global_enabled);
    } catch (err) {
      setMarketAiError(err instanceof Error ? err.message : "Erro ao alterar a configuração");
    } finally {
      setToggling(null);
    }
  };

  return (
    <AdminShell>
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "24px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
          <span style={{ fontSize: 22, color: GOLD }}>⚙</span>
          <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: 0 }}>{t("adm_settings_title")}</h1>
        </div>
        <p style={{ fontSize: 14, color: "#8a93a2", margin: "0 0 28px" }}>
          {t("adm_settings_desc")}
        </p>

        <div style={{ backgroundColor: "#fff", border: `1px solid ${marketAiGlobal ? "#86efac" : "#e8eaed"}`, borderRadius: 14, padding: 22, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: 11, backgroundColor: marketAiGlobal ? "#f0fdf4" : "#fef9ee", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>
              🧠
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 4 }}>Lançamento da IA de Mercado</div>
              <div style={{ fontSize: 12, color: "#8a93a2", lineHeight: 1.5 }}>
                {marketAiGlobal
                  ? "Acesso global ativo: todos os usuários autenticados podem usar a IA, respeitando seus créditos."
                  : "Pré-lançamento: somente administradores e usuários liberados individualmente no CRM têm acesso."}
              </div>
              {marketAiError && (
                <div style={{ marginTop: 10, color: "#dc2626", fontSize: 12 }}>{marketAiError}</div>
              )}
              <a
                href="/admin/ia-mercado"
                style={{ display: "inline-block", marginTop: 12, color: "#1e3a5f", fontSize: 12, fontWeight: 800, textDecoration: "none" }}
              >
                Gerenciar acessos e documentos do Ideal 360° →
              </a>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, flexShrink: 0 }}>
              {marketAiLoading || toggling === "market_ai_enabled" ? (
                <div style={{ width: 44, height: 24, backgroundColor: "#e8eaed", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ fontSize: 10, color: "#aaa" }}>...</span>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={marketAiGlobal}
                    aria-label="Liberar IA de Mercado para todos"
                    onClick={toggleMarketAiGlobal}
                    style={{
                      width: 44,
                      height: 24,
                      padding: 0,
                      border: 0,
                      borderRadius: 12,
                      backgroundColor: marketAiGlobal ? "#16a34a" : "#d1d5db",
                      cursor: "pointer",
                      position: "relative",
                      transition: "background 0.2s",
                    }}
                  >
                    <span style={{
                      position: "absolute",
                      top: 2,
                      left: marketAiGlobal ? 22 : 2,
                      width: 20,
                      height: 20,
                      borderRadius: "50%",
                      backgroundColor: "#fff",
                      transition: "left 0.2s",
                      boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
                    }} />
                  </button>
                  <span style={{ fontSize: 10, fontWeight: 700, color: marketAiGlobal ? "#16a34a" : "#9ca3af" }}>
                    {marketAiGlobal ? "ON" : "OFF"}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 14, padding: 22, marginBottom: 20 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 4 }}>{t("adm_feature_flags_title")}</div>
          <p style={{ fontSize: 13, color: "#8a93a2", margin: "0 0 20px" }}>
            {t("adm_feature_flags_desc")}
          </p>

          {loading ? (
            <div style={{ textAlign: "center", padding: 40, color: "#aaa" }}>⏳ {t("adm_loading")}</div>
          ) : loadError ? (
            <div style={{ padding: 14, backgroundColor: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 10, color: "#dc2626", fontSize: 13 }}>{loadError}</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
              {FLAGS.map((flag, i) => (
                <div
                  key={flag.key}
                  style={{ display: "flex", alignItems: "flex-start", gap: 14, padding: "18px 0", borderTop: i > 0 ? "1px solid #e8eaed" : "none" }}
                >
                  <div style={{ width: 44, height: 44, borderRadius: 11, backgroundColor: flag.iconBg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0, marginTop: 2 }}>
                    {flag.icon}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: NAVY, marginBottom: 4 }}>{t(flag.labelKey)}</div>
                    <div style={{ fontSize: 12, color: "#8a93a2", lineHeight: 1.5 }}>{t(flag.descKey)}</div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, flexShrink: 0 }}>
                    {toggling === flag.key ? (
                      <div style={{ width: 44, height: 24, backgroundColor: "#e8eaed", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <span style={{ fontSize: 10, color: "#aaa" }}>...</span>
                      </div>
                    ) : (
                      <>
                        <div
                          onClick={() => toggle(flag.key)}
                          style={{
                            width: 44,
                            height: 24,
                            borderRadius: 12,
                            backgroundColor: flags[flag.key] ? NAVY : "#d1d5db",
                            cursor: "pointer",
                            position: "relative",
                            transition: "background 0.2s",
                          }}
                        >
                          <div style={{
                            position: "absolute",
                            top: 2,
                            left: flags[flag.key] ? 22 : 2,
                            width: 20,
                            height: 20,
                            borderRadius: "50%",
                            backgroundColor: "#fff",
                            transition: "left 0.2s",
                            boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
                          }} />
                        </div>
                        <span style={{ fontSize: 10, fontWeight: 700, color: flags[flag.key] ? NAVY : "#9ca3af" }}>
                          {flags[flag.key] ? "ON" : "OFF"}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 14, padding: 22 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 14 }}>{t("adm_info_title")}</div>
          {[
            { bold: "Feature Flags", text: "permitem controlar funcionalidades sem deploy." },
            { bold: "IA de Mercado", text: "pode ser liberada para usuários individuais no CRM antes do lançamento global." },
            { bold: t("adm_flag_maintenance"), text: 'exibe uma tela de "Voltamos já" para todos os usuários não-admin.' },
            { bold: "Alterações", text: "são instantâneas e afetam todos os usuários ativos." },
          ].map((item, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 10 }}>
              <span style={{ color: "#555", marginTop: 1 }}>•</span>
              <span style={{ fontSize: 13, color: "#555", lineHeight: 1.5 }}>
                <strong>{item.bold}</strong> {item.text}
              </span>
            </div>
          ))}
        </div>
      </div>
    </AdminShell>
  );
}
