import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, AppState, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@/components/ui/Icon";
import { useColors } from "@/hooks/useColors";
import { useCorporateAccess } from "@/hooks/useCorporateAccess";
import { useAuth } from "@/context/AuthContext";
import {
  InviteApiError, acceptInvitation, listMyInvitations, newInviteKey, type ReceivedInvitation,
} from "@/services/corporateInvitations";

interface Attempt { id: string; version: number; key: string; uid: string }
function parseAttempt(raw: string | null, uid: string): Attempt | null {
  try {
    const a = raw ? JSON.parse(raw) as Record<string, unknown> | null : null;
    if (a && typeof a === "object" && a.uid === uid && typeof a.id === "string" && a.id.length > 0 && a.id.length <= 64
      && typeof a.version === "number" && Number.isInteger(a.version) && a.version > 0
      && typeof a.key === "string" && a.key.length >= 8 && a.key.length <= 64) return a as unknown as Attempt;
  } catch { /* invalid stored value */ }
  return null;
}
const DEFINITIVE = [400, 401, 403, 404, 409, 413, 422];
type Msg = { tone: "ok" | "error" | "warn"; text: string } | null;

export default function CorporateInvitationsScreen() {
  const router = useRouter();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const corp = useCorporateAccess();
  const corpRefreshRef = useRef(corp.refresh);
  corpRefreshRef.current = corp.refresh;
  const uid = session?.user?.id ?? "anon";
  const storeKey = `ibhub.corporate.accept.${uid}`;
  const [items, setItems] = useState<ReceivedInvitation[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const sendingRef = useRef(false);
  const uidRef = useRef(uid);
  uidRef.current = uid;
  const reqSeq = useRef(0);
  const lastLoad = useRef(0);
  const topPad = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : 20 + insets.bottom;

  const refresh = useCallback(async (pull = false) => {
    const seq = ++reqSeq.current;
    if (pull) setRefreshing(true); else setLoading(true);
    setError(false);
    try {
      const r = await listMyInvitations();
      if (seq === reqSeq.current) { setItems(Array.isArray(r) ? r : []); lastLoad.current = Date.now(); }
    } catch { if (seq === reqSeq.current) setError(true); }
    finally { if (seq === reqSeq.current) { setLoading(false); setRefreshing(false); } }
  }, []);

  // Account change: drop every user-scoped value and ignore any in-flight result.
  useEffect(() => {
    reqSeq.current += 1;
    setItems(null); setAttempt(null); setMsg(null); setConfirmId(null); setError(false);
    if (!session?.user?.id) { setLoading(false); return; }
    setLoading(true);
    void refresh();
    AsyncStorage.getItem(storeKey).then(r => {
      if (uidRef.current !== uid) return;
      const a = parseAttempt(r, uid);
      if (a) setAttempt(a); else if (r) void AsyncStorage.removeItem(storeKey).catch(() => {});
    }).catch(() => {});
  }, [refresh, storeKey, uid, session?.user?.id]);

  useEffect(() => {
    const maybe = () => { if (uidRef.current !== "anon" && !sendingRef.current && Date.now() - lastLoad.current > 15_000) void refresh(); };
    const sub = AppState.addEventListener("change", st => { if (st === "active") maybe(); });
    const t = setInterval(() => { if (AppState.currentState === "active") maybe(); }, 45_000);
    return () => { sub.remove(); clearInterval(t); };
  }, [refresh]);

  const run = async (att: Attempt, retry: boolean, held = false) => {
    if (!held) {
      if (sendingRef.current) return;
      sendingRef.current = true; setSending(true);
    }
    setMsg(null);
    try {
      const res = await acceptInvitation(att.id, att.version, att.key);
      await AsyncStorage.removeItem(storeKey).catch(() => {});
      if (uidRef.current !== att.uid) return;
      setAttempt(null); setConfirmId(null);
      if (res.state === "active") void corpRefreshRef.current();
      setMsg({ tone: "ok", text: t(res.state === "active" ? "corporate_invites.okActive" : "corporate_invites.ok", { v: res.version }) + (res.replayed ? ` ${t("corporate_invites.replayed")}` : "") });
      await refresh();
    } catch (e) {
      const status = e instanceof InviteApiError ? e.status : 0;
      if (!retry && DEFINITIVE.includes(status)) {
        await AsyncStorage.removeItem(storeKey).catch(() => {});
        setAttempt(null); setConfirmId(null);
        setMsg({ tone: "error", text: status === 403 ? t("corporate_invites.denied") : status === 401 ? t("corporate_invites.session") : t("corporate_invites.conflict") });
        void refresh();
      } else {
        if (uidRef.current !== att.uid) return;
        setAttempt(att); setConfirmId(null);
        if (retry) void refresh();
        setMsg({ tone: "warn", text: t("corporate_invites.uncertain") });
      }
    } finally { sendingRef.current = false; setSending(false); }
  };

  const confirm = async (inv: ReceivedInvitation) => {
    // Take the lock synchronously, before any await, so a double tap cannot mint a second key.
    if (sendingRef.current || attempt || uid === "anon") return;
    sendingRef.current = true; setSending(true);
    const att: Attempt = { id: inv.id, version: inv.version, key: newInviteKey(), uid };
    try { await AsyncStorage.setItem(storeKey, JSON.stringify(att)); }
    catch { sendingRef.current = false; setSending(false); setMsg({ tone: "error", text: t("corporate_invites.errLoad") }); return; }
    setAttempt(att); void run(att, false, true);
  };

  const discard = () => {
    Alert.alert(t("corporate_invites.discard"), t("corporate_invites.discardConfirm"), [
      { text: t("corporate_invites.cancel"), style: "cancel" },
      { text: t("corporate_invites.discard"), style: "destructive", onPress: () => { void AsyncStorage.removeItem(storeKey).catch(() => {}); setAttempt(null); setMsg(null); } },
    ]);
  };

  const fmt = (iso: string) => { try { return new Date(iso).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" }); } catch { return iso; } };
  const toneBg = { ok: "#d1fae5", error: "#fee2e2", warn: "#fef3c7" };

  return (
    <View style={[s.container, { backgroundColor: colors.background }]}>
      <View style={[s.header, { paddingTop: topPad + 14, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel={t("corporate_invites.back")} testID="button-back">
          <Feather name="arrow-left" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[s.title, { color: colors.navy }]}>{t("corporate_invites.title")}</Text>
        <View style={{ width: 22 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, rowGap: 14, paddingBottom: bottomPad }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh(true)} />}>
        <View style={[s.card, { borderColor: colors.gold, borderLeftWidth: 4 }]}>
          <Text style={[s.body, { color: colors.navy }]}>{t("corporate_invites.intro")}</Text>
        </View>
        <View style={[s.card, { borderColor: colors.border }]}>
          <Text style={[s.h, { color: colors.navy }]}>{t("corporate_invites.howTitle")}</Text>
          <Text style={[s.body, { color: colors.mutedForeground }]}>{t("corporate_invites.how")}</Text>
        </View>
        {msg && <View style={[s.card, { backgroundColor: toneBg[msg.tone], borderColor: colors.border }]}><Text style={[s.body, { color: "#1f2937" }]}>{msg.text}</Text></View>}
        {attempt && !sending && (
          <View style={{ rowGap: 8 }}>
            <TouchableOpacity style={[s.btn, { backgroundColor: colors.gold }]} onPress={() => void run(attempt, true)} testID="button-resend-accept">
              <Text style={[s.btnText, { color: colors.navy }]}>{t("corporate_invites.resend")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.btn, { borderColor: colors.border, borderWidth: 1 }]} onPress={discard} testID="button-discard-accept">
              <Text style={[s.btnText, { color: colors.navy }]}>{t("corporate_invites.discard")}</Text>
            </TouchableOpacity>
          </View>
        )}
        {loading && !items ? (
          <ActivityIndicator color={colors.gold} style={{ marginTop: 24 }} accessibilityLabel={t("corporate_invites.loading")} />
        ) : error ? (
          <View style={[s.card, { borderColor: colors.border }]}>
            <Text style={[s.body, { color: colors.navy }]}>{t("corporate_invites.errLoad")}</Text>
            <TouchableOpacity style={[s.btn, { borderColor: colors.border, borderWidth: 1, marginTop: 10 }]} onPress={() => void refresh()}>
              <Text style={[s.btnText, { color: colors.navy }]}>{t("corporate_invites.retry")}</Text>
            </TouchableOpacity>
          </View>
        ) : items && items.length === 0 ? (
          <View style={[s.card, { borderColor: colors.border, alignItems: "center", padding: 28 }]}>
            <Feather name="mail" size={26} color={colors.mutedForeground} />
            <Text style={[s.h, { color: colors.navy, marginTop: 8 }]}>{t("corporate_invites.emptyTitle")}</Text>
            <Text style={[s.body, { color: colors.mutedForeground, textAlign: "center" }]}>{t("corporate_invites.emptyBody")}</Text>
          </View>
        ) : (
          (items ?? []).map(inv => {
            const expired = new Date(inv.expires_at).getTime() <= Date.now();
            const open = confirmId === inv.id;
            return (
              <View key={inv.id} style={[s.card, { borderColor: colors.border }]} testID={`card-invitation-${inv.id}`}>
                <Text style={[s.h, { color: colors.navy }]}>{inv.company_name}</Text>
                <Text style={[s.body, { color: colors.mutedForeground }]}>
                  {t("corporate_invites.seat")} {inv.seat_number} · {t("corporate_invites.plan")}: {inv.plan_name}
                </Text>
                <Text style={[s.body, { color: expired ? "#a82a2a" : colors.mutedForeground, marginBottom: 10 }]}>
                  {expired ? t("corporate_invites.expired") : `${t("corporate_invites.expires")} ${fmt(inv.expires_at)}`}
                </Text>
                {open ? (
                  <View>
                    <Text style={[s.h, { color: colors.navy }]}>{t("corporate_invites.confirmTitle")}</Text>
                    <Text style={[s.body, { color: colors.navy, marginVertical: 6 }]}>{t(inv.contract_state === "active" ? "corporate_invites.confirmBodyActive" : "corporate_invites.confirmBody", { seat: inv.seat_number, company: inv.company_name })}</Text>
                    <View style={{ flexDirection: "row", columnGap: 8 }}>
                      <TouchableOpacity style={[s.btn, { backgroundColor: colors.gold, opacity: sending ? 0.6 : 1 }]} disabled={sending || !!attempt} onPress={() => void confirm(inv)} testID={`button-confirm-${inv.id}`}>
                        <Text style={[s.btnText, { color: colors.navy }]}>{sending ? t("corporate_invites.accepting") : t("corporate_invites.confirm")}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[s.btn, { borderColor: colors.border, borderWidth: 1 }]} disabled={sending} onPress={() => setConfirmId(null)}>
                        <Text style={[s.btnText, { color: colors.navy }]}>{t("corporate_invites.cancel")}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity style={[s.btn, { backgroundColor: colors.gold, opacity: expired || attempt ? 0.5 : 1 }]} disabled={expired || !!attempt || sending} onPress={() => setConfirmId(inv.id)} testID={`button-accept-${inv.id}`}>
                    <Text style={[s.btnText, { color: colors.navy }]}>{t("corporate_invites.accept")}</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, backgroundColor: "#fff", borderBottomWidth: 1 },
  title: { fontSize: 17, fontWeight: "700" },
  card: { backgroundColor: "#fff", borderWidth: 1, borderRadius: 14, padding: 14, rowGap: 4 },
  h: { fontSize: 15, fontWeight: "800" },
  body: { fontSize: 13, lineHeight: 19 },
  btn: { borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" },
  btnText: { fontSize: 14, fontWeight: "800" },
});
