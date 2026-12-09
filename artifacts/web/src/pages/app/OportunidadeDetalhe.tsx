import { useTranslation } from "react-i18next";
import React, { useEffect, useState, useRef } from "react";
import { useLocation, useRoute } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { AppShell } from "@/components/layout/AppShell";
import { fmtDate } from "@/lib/formatLocale";
import {
  AppOpportunity,
  fetchOpportunityById,
  applyToJob,
  uploadCV,
  getCvSignedUrl,
  expressInterest,
  trackOpportunityView,
  getOrCreateWebConversation,
  sendWebMessage,
} from "@/services/api";
import { Icon } from "@/components/ui/Icon";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";

export default function OportunidadeDetalhe() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/app/oportunidades/:id");
  const id = params?.id ?? "";

  const [opp, setOpp] = useState<AppOpportunity | null>(null);
  const [loading, setLoading] = useState(true);

  const [showApply, setShowApply] = useState(false);
  const [message, setMessage] = useState("");
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [cvUrl, setCvUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isInterested, setIsInterested] = useState(false);
  const [myCvSignedUrl, setMyCvSignedUrl] = useState<string | null>(null);
  const [applyError, setApplyError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!id || !user?.id) return;
    fetchOpportunityById(id, user.id).then((data) => {
      setOpp(data);
      if (data?.is_interested) setIsInterested(true);
      setLoading(false);
      if (data && data.created_by !== user.id) {
        trackOpportunityView(id);
      }
    });
  }, [id, user?.id]);

  const handleApply = async () => {
    if (!opp || !user?.id) return;
    setSubmitting(true);

    let finalCvUrl = cvUrl.trim() || null;

    if (cvFile && !finalCvUrl) {
      setUploading(true);
      const uploaded = await uploadCV(cvFile, user.id);
      setUploading(false);
      if (!uploaded) {
        setApplyError(t("opp_cv_upload_error"));
        setSubmitting(false);
        return;
      }
      finalCvUrl = uploaded;
    }

    const ok = await applyToJob(opp.id, user.id, finalCvUrl, message.trim() || null);
    if (!ok) {
      setSubmitting(false);
      setApplyError(t("opp_apply_error"));
      return;
    }

    setShowApply(false);
    setOpp((prev) => prev ? { ...prev, is_applied: true, applications_count: (prev.applications_count ?? 0) + 1 } : prev);
    const candidateMsg = message.trim();
    setMessage("");
    setCvUrl("");
    setCvFile(null);
    if (finalCvUrl) {
      getCvSignedUrl(finalCvUrl).then((url) => setMyCvSignedUrl(url));
    }

    // Open a company-scoped chat so the recruiter receives the candidate's
    // opening message in the COMPANY inbox (not the owner's personal DM).
    const chatTargetId = opp.company_page?.owner_id ?? opp.created_by ?? null;
    const cpId = opp.company_page_id ?? null;
    if (chatTargetId && chatTargetId !== user.id) {
      const convoId = await getOrCreateWebConversation(user.id, chatTargetId, cpId, true);
      if (convoId) {
        const appMsg = [
          `Me candidatei na sua vaga **${opp.title}**${finalCvUrl ? " e meu currículo abaixo" : ""}.`,
          candidateMsg ? `\n\n${candidateMsg}` : "",
        ].join("");
        await sendWebMessage(convoId, user.id, appMsg);
        if (finalCvUrl) {
          const cvLabel = cvFile?.name ?? "Currículo.pdf";
          await sendWebMessage(convoId, user.id, `[attachment]:${finalCvUrl}|${cvLabel}`);
        }
        setSubmitting(false);
        setLocation(`/app/mensagens?conv=${convoId}`);
        return;
      }
    }
    setSubmitting(false);
  };

  const handleInterest = async () => {
    if (!opp || !user?.id || isInterested) return;
    setSubmitting(true);
    const ok = await expressInterest(opp.id, user.id);
    if (!ok) {
      setSubmitting(false);
      return;
    }
    setIsInterested(true);

    // Open a company-scoped chat so the buyer's inquiry lands in the
    // COMPANY inbox (not the owner's personal DM).
    const chatTargetId = opp.company_page?.owner_id ?? opp.created_by ?? null;
    const cpId = opp.company_page_id ?? null;
    if (chatTargetId && chatTargetId !== user.id) {
      const convoId = await getOrCreateWebConversation(user.id, chatTargetId, cpId, true);
      if (convoId) {
        const intMsg = `Tenho interesse em **${opp.title}**. Pode me passar mais informações?`;
        await sendWebMessage(convoId, user.id, intMsg);
        setSubmitting(false);
        setLocation(`/app/mensagens?conv=${convoId}`);
        return;
      }
    }
    setSubmitting(false);
  };

  if (loading) {
    return (
      <AppShell>
        <div style={{ textAlign: "center", padding: 80 }}>
          <div style={{ fontSize: 32 }}><Icon name="hourglass" size={32} /></div>
          <p style={{ color: "#aaa" }}>{t("opp_loading")}</p>
        </div>
      </AppShell>
    );
  }

  if (!opp) {
    return (
      <AppShell>
        <div style={{ textAlign: "center", padding: 80 }}>
          <div style={{ fontSize: 48 }}><Icon name="frown" size={48} /></div>
          <h2 style={{ color: NAVY }}>{t("opor_det_not_found")}</h2>
          <button
            onClick={() => setLocation("/app/oportunidades")}
            style={{ color: GOLD, background: "none", border: "none", cursor: "pointer", fontSize: 15, fontWeight: 700 }}
          >{t("opor_det_back")}</button>
        </div>
      </AppShell>
    );
  }

  const isOwner = user?.id === opp.created_by;
  const isVaga = opp.type === "vaga";

  return (
    <AppShell>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "24px 16px" }}>
        {/* Back */}
        <button
          onClick={() => setLocation("/app/oportunidades")}
          style={{ background: "none", border: "none", cursor: "pointer", color: "#8a93a2", fontSize: 14, marginBottom: 16, display: "flex", alignItems: "center", gap: 6 }}
        >{t("opor_det_back_list")}</button>

        {/* Main card */}
        <div style={{ backgroundColor: "#fff", borderRadius: 16, border: "1px solid #e8eaed", padding: 28, marginBottom: 16 }}>
          <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: "0 0 8px" }}>{opp.title}</h1>

          {isVaga && opp.company ? (
            <p style={{ fontSize: 15, color: "#8a93a2", margin: "0 0 16px" }}>{opp.company}</p>
          ) : opp.creator?.full_name ? (
            <p style={{ fontSize: 15, color: GOLD, margin: "0 0 16px" }}>
              por <span onClick={() => opp.creator?.id && setLocation(`/app/usuario/${opp.creator.id}`)} style={{ cursor: opp.creator?.id ? "pointer" : "default", textDecoration: opp.creator?.id ? "underline" : "none" }}>{opp.creator.full_name}</span>
            </p>
          ) : null}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
            {opp.category && (
              <span style={{ backgroundColor: `${NAVY}18`, color: NAVY, fontSize: 12, fontWeight: 700, padding: "4px 12px", borderRadius: 8 }}>
                {opp.category}
              </span>
            )}
            {opp.contract_type && (
              <span style={{ backgroundColor: "#f0fdf4", color: "#16a34a", fontSize: 12, fontWeight: 700, padding: "4px 12px", borderRadius: 8 }}>
                {opp.contract_type}
              </span>
            )}
          </div>

          <div style={{ display: "grid", gap: 10, marginBottom: 20 }}>
            {opp.location && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "#555" }}>
                <span><Icon name="pin" size={18} /></span> {opp.location}
              </div>
            )}
            {isVaga && opp.salary && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: GOLD, fontWeight: 700 }}>
                <span>💰</span> {opp.salary}
              </div>
            )}
            {!isVaga && opp.price && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: GOLD, fontWeight: 700 }}>
                <span><Icon name="tag" size={18} /></span> {opp.price}
              </div>
            )}
            {opp.contact_email && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                <span><Icon name="mail" size={18} /></span>
                <a href={`mailto:${opp.contact_email}`} style={{ color: GOLD }}>
                  {opp.contact_email}
                </a>
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#aaa" }}>
              <span><Icon name="calendar" size={18} /></span> {t("opor_det_published")} {fmtDate(opp.created_at, {}, lang)}
            </div>
            {isVaga && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#aaa" }}>
                <span><Icon name="users" size={18} /></span> {opp.applications_count ?? 0} {t("opor_det_applications")}
              </div>
            )}
          </div>

          {opp.description && (
            <>
              <hr style={{ border: "none", borderTop: "1px solid #e8eaed", margin: "20px 0" }} />
              <h3 style={{ fontSize: 16, fontWeight: 700, color: NAVY, marginBottom: 10 }}>{t("opor_det_description")}</h3>
              <p style={{ fontSize: 14, color: "#555", lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{opp.description}</p>
            </>
          )}

          {opp.expires_at && (
            <div style={{ marginTop: 16, padding: 12, backgroundColor: "#fff7ed", borderRadius: 10, border: "1px solid #fed7aa", display: "flex", alignItems: "center", gap: 8 }}>
              <span><Icon name="alert" size={18} /></span>
              <span style={{ fontSize: 13, color: "#92400e" }}>{t("opor_det_expires")} {fmtDate(opp.expires_at, {}, lang)}</span>
            </div>
          )}
        </div>

        {/* Action area */}
        {!isOwner && (
          <div style={{ backgroundColor: "#fff", borderRadius: 16, border: "1px solid #e8eaed", padding: 24 }}>
            {isVaga ? (
              opp.is_applied ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 20 }}><Icon name="check" size={20} /></span>
                    <span style={{ fontSize: 15, fontWeight: 700, color: "#16a34a" }}>{t("opor_det_applied")}</span>
                  </div>
                  {myCvSignedUrl && (
                    <a
                      href={myCvSignedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: 13, color: GOLD, fontWeight: 600, textDecoration: "none" }}
                    ><Icon name="file" size={16} style={{ marginRight: 6 }} />{t("opor_det_view_cv")}</a>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => { setApplyError(""); setShowApply(true); }}
                  style={{
                    width: "100%",
                    padding: "14px 0",
                    backgroundColor: GOLD,
                    color: "#fff",
                    border: "none",
                    borderRadius: 12,
                    fontSize: 15,
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >📤 {t("opp_apply_btn")}</button>
              )
            ) : (
              isInterested ? (
                <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "center", padding: 16 }}>
                  <span style={{ fontSize: 20 }}><Icon name="check" size={20} /></span>
                  <span style={{ fontSize: 15, fontWeight: 700, color: GOLD }}>{t("opor_det_interested")}</span>
                </div>
              ) : (
                <button
                  onClick={handleInterest}
                  disabled={submitting}
                  style={{
                    width: "100%",
                    padding: "14px 0",
                    backgroundColor: NAVY,
                    color: "#fff",
                    border: "none",
                    borderRadius: 12,
                    fontSize: 15,
                    fontWeight: 800,
                    cursor: "pointer",
                    opacity: submitting ? 0.6 : 1,
                  }}
                >{submitting ? t("opp_sending") : t("opp_apply_btn")}</button>
              )
            )}
          </div>
        )}

        {/* Apply modal */}
        {showApply && (
          <div
            style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.45)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
            onClick={() => { setApplyError(""); setShowApply(false); }}
          >
            <div
              style={{ backgroundColor: "#fff", borderRadius: "22px 22px 0 0", padding: "28px 28px 40px", width: "100%", maxWidth: 600 }}
              onClick={(e) => e.stopPropagation()}
            >
              <h2 style={{ fontSize: 20, fontWeight: 800, color: NAVY, margin: "0 0 4px" }}>{t("opor_det_apply_title")}</h2>
              <p style={{ fontSize: 13, color: "#8a93a2", margin: "0 0 20px" }}>{opp.title}</p>

              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "#555", display: "block", marginBottom: 6 }}>
                  {t("opor_det_cv_label")}
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setCvFile(f);
                    if (f) setCvUrl("");
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    border: `1px dashed ${cvFile ? GOLD : "#d1d5db"}`,
                    borderRadius: 12,
                    backgroundColor: cvFile ? `${GOLD}0d` : "#f9fafb",
                    color: cvFile ? GOLD : "#8a93a2",
                    fontSize: 13,
                    fontWeight: cvFile ? 700 : 500,
                    cursor: "pointer",
                    textAlign: "left",
                    boxSizing: "border-box",
                  }}
                >
                  {cvFile ? `📄 ${cvFile.name}` : `📎 ${t("opor_det_cv_select")}`}
                </button>
                {cvFile && (
                  <button
                    type="button"
                    onClick={() => { setCvFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}
                    style={{ background: "none", border: "none", color: "#dc2626", fontSize: 12, cursor: "pointer", marginTop: 4 }}
                  >✕ {t("opor_det_cv_remove")}</button>
                )}
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "#555", display: "block", marginBottom: 6 }}>
                  {t("opor_det_link_label")} <span style={{ color: "#aaa", fontWeight: 400 }}>({t("opor_det_link_alt")})</span>
                </label>
                <input aria-label={t("opor_det_link_placeholder")}
                  value={cvUrl}
                  onChange={(e) => { setCvUrl(e.target.value); if (e.target.value) setCvFile(null); }}
                  placeholder={t("opor_det_link_placeholder")}
                  disabled={!!cvFile}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    border: "1px solid #e8eaed",
                    borderRadius: 12,
                    fontSize: 14,
                    outline: "none",
                    fontFamily: "inherit",
                    boxSizing: "border-box",
                    backgroundColor: cvFile ? "#f3f4f6" : "#fff",
                    color: cvFile ? "#aaa" : "#111",
                  }}
                />
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "#555", display: "block", marginBottom: 6 }}>
                  {t("opor_det_msg_label")} <span style={{ color: "#aaa", fontWeight: 400 }}>({t("opor_det_msg_optional")})</span>
                </label>
                <textarea aria-label={t("opp_pitch_placeholder")}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={t("opp_pitch_placeholder")}
                  rows={4}
                  style={{
                    width: "100%",
                    padding: 14,
                    border: "1px solid #e8eaed",
                    borderRadius: 12,
                    fontSize: 14,
                    resize: "vertical",
                    outline: "none",
                    fontFamily: "inherit",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <button
                onClick={handleApply}
                disabled={submitting || uploading}
                style={{
                  width: "100%",
                  padding: 15,
                  backgroundColor: submitting || uploading ? "#ccc" : GOLD,
                  color: "#fff",
                  border: "none",
                  borderRadius: 12,
                  fontSize: 15,
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >{uploading ? t("opp_sending_cv") : submitting ? t("opp_sending_apply") : t("opp_submit_apply")}</button>
              {applyError && (
                <p style={{ fontSize: 13, color: "#dc2626", backgroundColor: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px", margin: "12px 0 0" }}>{applyError}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
