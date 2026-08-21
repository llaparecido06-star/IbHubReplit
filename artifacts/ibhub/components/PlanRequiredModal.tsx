import React from "react";
import { ActivityIndicator, Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Feather } from "@/components/ui/Icon";
import { useColors } from "@/hooks/useColors";
import { formatPlanPrice, usePlans } from "@/hooks/usePlans";

interface PlanRequiredModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Shown before an account without an active entitlement can purchase extra
 * credits. The subscription screen remains the single place that completes
 * the chosen plan purchase (including native iOS IAP).
 */
export function PlanRequiredModal({ visible, onClose }: PlanRequiredModalProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const router = useRouter();
  const { paidPlans, loading } = usePlans();

  const openPlans = () => {
    onClose();
    router.push("/subscription" as any);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: "#fff" }]}>
          <View style={styles.header}>
            <View style={[styles.icon, { backgroundColor: `${colors.gold}18` }]}>
              <Feather name="lock" size={18} color={colors.gold} />
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Feather name="x" size={21} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.title, { color: colors.navy }]}>{t("credit_shop.plan_required_title")}</Text>
          <Text style={[styles.description, { color: colors.mutedForeground }]}>{t("credit_shop.plan_required_desc")}</Text>

          <View style={styles.planList}>
            {loading ? (
              <View style={styles.loading}>
                <ActivityIndicator color={colors.gold} />
              </View>
            ) : paidPlans.map(plan => {
              const price = formatPlanPrice(plan);
              return (
                <TouchableOpacity
                  key={plan.id}
                  onPress={openPlans}
                  style={[styles.planCard, { borderColor: colors.border }]}
                  activeOpacity={0.8}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.planName, { color: colors.navy }]}>{plan.name}</Text>
                    <Text style={[styles.planSubtitle, { color: colors.mutedForeground }]}>{plan.subtitle}</Text>
                    <Text style={[styles.planPrice, { color: colors.gold }]}>{price.main}{price.period}</Text>
                  </View>
                  <Feather name="chevron-right" size={18} color={colors.gold} />
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity onPress={onClose} style={styles.cancel}>
            <Text style={[styles.cancelText, { color: colors.mutedForeground }]}>{t("common.cancel")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(13,27,42,0.52)" },
  card: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 22, maxHeight: "82%" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "900" },
  description: { fontSize: 13, lineHeight: 19, marginTop: 7 },
  planList: { gap: 10, marginTop: 18 },
  loading: { paddingVertical: 24, alignItems: "center" },
  planCard: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 12, padding: 14 },
  planName: { fontSize: 15, fontWeight: "800" },
  planSubtitle: { fontSize: 12, marginTop: 2 },
  planPrice: { fontSize: 13, fontWeight: "800", marginTop: 7 },
  cancel: { alignSelf: "center", paddingVertical: 14, paddingHorizontal: 18, marginTop: 8 },
  cancelText: { fontSize: 13, fontWeight: "700" },
});