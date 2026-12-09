import { useTranslation } from "react-i18next";
import React, { useEffect, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { AppShell } from "@/components/layout/AppShell";
import {
  AppEvent,
  EventParticipant,
  fetchEventById,
  fetchEventParticipants,
  registerForEvent,
  unregisterFromEvent,
} from "@/services/api";
import { fmtDate } from "@/lib/formatLocale";
import { Icon } from "@/components/ui/Icon";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";

export default function EventoDetalhe() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/app/eventos/:id");
  const id = params?.id ?? "";

  const [event, setEvent] = useState<AppEvent | null>(null);
  const [participants, setParticipants] = useState<EventParticipant[]>([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    if (!id || !user?.id) return;
    Promise.all([
      fetchEventById(id, user.id),
      fetchEventParticipants(id),
    ]).then(([ev, parts]) => {
      setEvent(ev);
      setParticipants(parts);
      setLoading(false);
    });
  }, [id, user?.id]);

  const handleToggle = async () => {
    if (!event || !user?.id) return;
    setToggling(true);
    const wasReg = !!event.is_registered;
    if (wasReg) {
      await unregisterFromEvent(event.id, user.id);
      setEvent((prev) => prev ? { ...prev, is_registered: false, attendees_count: Math.max((prev.attendees_count ?? 1) - 1, 0) } : prev);
      setParticipants((prev) => prev.filter((p) => p.user_id !== user.id));
    } else {
      await registerForEvent(event.id, user.id);
      setEvent((prev) => prev ? { ...prev, is_registered: true, attendees_count: (prev.attendees_count ?? 0) + 1 } : prev);
    }
    setToggling(false);
  };

  if (loading) {
    return (
      <AppShell>
        <div style={{ textAlign: "center", padding: 80 }}>
          <div style={{ fontSize: 32 }}><Icon name="hourglass" size={32} /></div>
          <p style={{ color: "#aaa" }}>{t("evento_det_loading")}</p>
        </div>
      </AppShell>
    );
  }

  if (!event) {
    return (
      <AppShell>
        <div style={{ textAlign: "center", padding: 80 }}>
          <div style={{ fontSize: 48 }}><Icon name="frown" size={48} /></div>
          <h2 style={{ color: NAVY }}>{t("evento_det_not_found")}</h2>
          <button
            onClick={() => setLocation("/app/oportunidades")}
            style={{ color: GOLD, background: "none", border: "none", cursor: "pointer", fontSize: 15, fontWeight: 700 }}
          >{t("evento_det_back")}</button>
        </div>
      </AppShell>
    );
  }

  const isOnline = event.location_type === "online";
  const isFree = event.entry_type === "gratuito";
  const isPast = new Date(event.start_date).getTime() < Date.now();
  const isFull = event.max_attendees != null && (event.attendees_count ?? 0) >= event.max_attendees;

  return (
    <AppShell>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "24px 16px" }}>
        <button
          onClick={() => setLocation("/app/oportunidades")}
          style={{ background: "none", border: "none", cursor: "pointer", color: "#8a93a2", fontSize: 14, marginBottom: 16, display: "flex", alignItems: "center", gap: 6 }}
        >{t("evento_det_back_opps")}</button>

        {/* Cover image */}
        {event.cover_image_url && (
          <img
            src={event.cover_image_url}
            alt={event.title}
            style={{ width: "100%", height: 220, objectFit: "cover", borderRadius: 16, marginBottom: 16 }}
          />
        )}

        {/* Main card */}
        <div style={{ backgroundColor: "#fff", borderRadius: 16, border: "1px solid #e8eaed", padding: 28, marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            <span style={{ backgroundColor: isOnline ? "#ede9fe" : "#f0f9ff", color: isOnline ? "#7c3aed" : "#0369a1", fontSize: 12, fontWeight: 700, padding: "4px 12px", borderRadius: 8 }}>
              {isOnline ? t("evento_det_online") : t("evento_det_presential")}
            </span>
            <span style={{ backgroundColor: isFree ? "#dcfce7" : "#fff7ed", color: isFree ? "#16a34a" : "#ea580c", fontSize: 12, fontWeight: 700, padding: "4px 12px", borderRadius: 8 }}>
              {isFree ? t("evento_det_free") : t("evento_det_paid")}
            </span>
            {isPast && (
              <span style={{ backgroundColor: "#f3f4f6", color: "#6b7280", fontSize: 12, fontWeight: 700, padding: "4px 12px", borderRadius: 8 }}>
                {t("evento_det_past")}
              </span>
            )}
          </div>

          <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: "0 0 16px" }}>{event.title}</h1>

          <div style={{ display: "grid", gap: 10, marginBottom: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "#555" }}>
              <span><Icon name="calendar" size={18} /></span> {fmtDate(event.start_date, { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }, lang)}
              {event.end_date && event.end_date !== event.start_date && (
                <span style={{ color: "#aaa" }}> — {fmtDate(event.end_date, { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }, lang)}</span>
              )}
            </div>
            {event.location && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "#555" }}>
                <span><Icon name="pin" size={18} /></span> {event.location}
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "#555" }}>
              <span><Icon name="users" size={18} /></span> {event.attendees_count ?? 0} {t("evento_det_attendees")}
              {event.max_attendees && (
                <span style={{ color: isFull ? "#dc2626" : "#aaa" }}>
                  {isFull ? ` — ${t("evento_det_full")}` : ` / ${event.max_attendees} ${t("evento_det_slots")}`}
                </span>
              )}
            </div>
          </div>

          {event.description && (
            <>
              <hr style={{ border: "none", borderTop: "1px solid #e8eaed", margin: "16px 0" }} />
              <h3 style={{ fontSize: 16, fontWeight: 700, color: NAVY, marginBottom: 10 }}>{t("evento_det_about")}</h3>
              <p style={{ fontSize: 14, color: "#555", lineHeight: 1.7, whiteSpace: "pre-wrap", margin: 0 }}>{event.description}</p>
            </>
          )}
        </div>

        {/* Registration action */}
        {!isPast && (
          <div style={{ backgroundColor: "#fff", borderRadius: 16, border: "1px solid #e8eaed", padding: 24, marginBottom: 16 }}>
            {event.is_registered ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 20 }}>🎟️</span>
                  <span style={{ fontSize: 15, fontWeight: 700, color: "#16a34a" }}>{t("evento_det_registered")}</span>
                </div>
                <button
                  onClick={handleToggle}
                  disabled={toggling}
                  style={{
                    padding: "10px 0",
                    backgroundColor: "#f3f4f6",
                    color: "#dc2626",
                    border: "none",
                    borderRadius: 10,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                    opacity: toggling ? 0.6 : 1,
                  }}
                >{toggling ? t("event_cancelling") : t("event_cancel_reg")}</button>
              </div>
            ) : (
              <button
                onClick={handleToggle}
                disabled={toggling || isFull}
                style={{
                  width: "100%",
                  padding: "14px 0",
                  backgroundColor: isFull ? "#e5e7eb" : GOLD,
                  color: isFull ? "#9ca3af" : "#fff",
                  border: "none",
                  borderRadius: 12,
                  fontSize: 15,
                  fontWeight: 800,
                  cursor: isFull ? "not-allowed" : "pointer",
                  opacity: toggling ? 0.6 : 1,
                }}
              >{toggling ? t("event_registering") : isFull ? t("event_full") : t("event_register")}</button>
            )}
          </div>
        )}

        {/* Participants list */}
        {participants.length > 0 && (
          <div style={{ backgroundColor: "#fff", borderRadius: 16, border: "1px solid #e8eaed", padding: 24 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: NAVY, margin: "0 0 16px" }}>
              <Icon name="users" size={16} style={{ marginRight: 6 }} />{t("evento_det_participants")} ({participants.length})
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {participants.map((p) => (
                <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div onClick={() => p.user_id && setLocation(`/app/usuario/${p.user_id}`)} style={{
                    width: 38, height: 38, borderRadius: "50%", flexShrink: 0,
                    backgroundColor: `${GOLD}22`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 16, overflow: "hidden", cursor: "pointer",
                  }}>
                    {p.profile?.avatar_url ? (
                      <img src={p.profile.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : "👤"}
                  </div>
                  <div>
                    <div onClick={() => p.user_id && setLocation(`/app/usuario/${p.user_id}`)} style={{ fontSize: 14, fontWeight: 600, color: NAVY, cursor: "pointer", display: "inline-block" }}>
                      {p.profile?.full_name ?? t("event_attendee_fallback")}
                    </div>
                    {p.profile?.plan && (
                      <div style={{ fontSize: 12, color: GOLD, fontWeight: 600, textTransform: "capitalize" }}>
                        {p.profile.plan}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
