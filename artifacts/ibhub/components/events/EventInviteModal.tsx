import React, { useState } from "react";
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { CAMPAIGN_URL } from "@/lib/eventInvite/core";
import { getInviteCopy } from "@/lib/eventInvite/copy";

const GOLD = "#D1A859";
const NAVY = "#0d1b2a";

export function EventInviteModal({ visible, onDismiss }: { visible: boolean; onDismiss: () => void }) {
  const { i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const c = getInviteCopy(i18n.language);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);

  const open = async () => {
    if (opening) return;
    setOpening(true);
    setFailed(false);
    try {
      await Linking.openURL(CAMPAIGN_URL);
      onDismiss();
    } catch {
      setFailed(true); // keep the invite visible so the user can retry
    } finally {
      setOpening(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onDismiss} accessibilityLabel={c.label}>
      <View style={[s.backdrop, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <View style={s.card} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={s.content} bounces={false}>
            <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel={c.close} hitSlop={12} style={s.close} testID="button-event-invite-close">
              <Text style={s.closeText}>X</Text>
            </Pressable>
            <Text style={s.eyebrow}>{c.eyebrow.toUpperCase()}</Text>
            <Text style={s.title} accessibilityRole="header">{c.title}</Text>
            <Text style={s.body}>{c.body}</Text>
            <Text style={s.when}>{c.when}</Text>
            {failed && <Text style={s.error} accessibilityLiveRegion="polite">{c.error}</Text>}
            <Pressable onPress={open} disabled={opening} accessibilityRole="button" accessibilityLabel={failed ? c.retry : c.cta} style={[s.cta, opening && { opacity: 0.7 }]} testID="button-event-invite-cta">
              <Text style={s.ctaText}>{failed ? c.retry : c.cta}</Text>
            </Pressable>
            <Pressable onPress={onDismiss} accessibilityRole="button" style={s.dismiss} testID="button-event-invite-dismiss">
              <Text style={s.dismissText}>{c.dismiss}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", paddingHorizontal: 20 },
  card: { backgroundColor: NAVY, borderRadius: 18, borderTopWidth: 4, borderTopColor: GOLD, maxHeight: "100%", overflow: "hidden" },
  content: { padding: 24 },
  close: { alignSelf: "flex-end", minWidth: 32, minHeight: 32, alignItems: "center", justifyContent: "center" },
  closeText: { color: "#d6dbe3", fontSize: 18, fontWeight: "700" },
  eyebrow: { color: GOLD, fontSize: 12, fontWeight: "700", letterSpacing: 1.2, marginBottom: 8 },
  title: { color: "#fff", fontSize: 24, fontWeight: "800", marginBottom: 12 },
  body: { color: "#d6dbe3", fontSize: 15, lineHeight: 22, marginBottom: 12 },
  when: { color: GOLD, fontSize: 15, fontWeight: "700", marginBottom: 20 },
  error: { color: "#ffb4b4", fontSize: 14, marginBottom: 12 },
  cta: { backgroundColor: GOLD, borderRadius: 12, paddingVertical: 14, alignItems: "center", minHeight: 48, justifyContent: "center" },
  ctaText: { color: NAVY, fontSize: 16, fontWeight: "800" },
  dismiss: { paddingVertical: 14, alignItems: "center", marginTop: 6 },
  dismissText: { color: "#d6dbe3", fontSize: 14, fontWeight: "600" },
});
