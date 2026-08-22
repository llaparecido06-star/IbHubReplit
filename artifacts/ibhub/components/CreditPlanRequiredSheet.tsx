import React, { useEffect, useState } from "react";
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/backendConfig";
import { guardedFetch } from "@/services/api/_shared";

interface Props {
  visible: boolean;
  onClose: () => void;
  onChoosePlan: (planId: string) => void;
}

interface PaidPlan {
  id: string;
  name: string;
  subtitle: string;
  price_cents: number;
}

export default function CreditPlanRequiredSheet({ visible, onClose, onChoosePlan }: Props) {
  const colors = useColors();
  const { t } = useTranslation();
  const { session } = useAuth();
  const [plans, setPlans] = useState<PaidPlan[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible || !session?.access_token) return;
    let cancelled = false;
    setLoading(true);
    guardedFetch(`${API_URL}/stripe/credit-purchase-eligibility`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json() as { plans?: PaidPlan[] };
        if (!cancelled) setPlans(Array.isArray(data.plans) ? data.plans : []);
      })
      .catch(() => { if (!cancelled) setPlans([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [visible, session?.access_token]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: "#fff" }]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.navy }]}>{t("credit_purchase_gate.title")}</Text>
              <Text style={[styles.description, { color: colors.mutedForeground }]}>{t("credit_purchase_gate.description")}</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Text style={[styles.close, { color: colors.mutedForeground }]}>×</Text>
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.gold} />
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.planList} showsVerticalScrollIndicator={false}>
              {plans.map(plan => (
                <View key={plan.id} style={[styles.planCard, { borderColor: colors.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.planName, { color: colors.navy }]}>{plan.name}</Text>
                    <Text style={[styles.planSubtitle, { color: colors.mutedForeground }]}>{plan.subtitle}</Text>
                    <Text style={[styles.planPrice, { color: colors.gold }]}>
                      R$ {(plan.price_cents / 100).toFixed(2).replace(".", ",")}/mês
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => onChoosePlan(plan.id)}
                    style={[styles.chooseButton, { backgroundColor: colors.gold }]}
                    activeOpacity={0.82}
                  >
                    <Text style={[styles.chooseButtonText, { color: colors.navy }]}>{t("credit_purchase_gate.choose_plan")}</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(13,27,42,0.45)" },
  sheet: { maxHeight: "78%", borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 28 },
  header: { flexDirection: "row", gap: 12, marginBottom: 16 },
  title: { fontSize: 19, fontWeight: "900" },
  description: { marginTop: 6, fontSize: 13, lineHeight: 19 },
  close: { fontSize: 28, lineHeight: 26 },
  loading: { paddingVertical: 32, alignItems: "center" },
  planList: { gap: 10 },
  planCard: { borderWidth: 1, borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  planName: { fontSize: 15, fontWeight: "800" },
  planSubtitle: { marginTop: 3, fontSize: 12, lineHeight: 16 },
  planPrice: { marginTop: 7, fontSize: 14, fontWeight: "900" },
  chooseButton: { borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10 },
  chooseButtonText: { fontSize: 12, fontWeight: "800" },
});