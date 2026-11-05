import React from "react";
import { Text, View, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useColors } from "@/hooks/useColors";
import { androidPurchaseNotice } from "@/lib/androidPurchasePolicy";

export function AndroidPurchaseNotice({ fullScreen = false }: { fullScreen?: boolean }) {
  const { i18n } = useTranslation();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [title, body, back] = androidPurchaseNotice(i18n.resolvedLanguage ?? i18n.language);
  return <View style={fullScreen ? { flex: 1, backgroundColor: colors.background, padding: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 } : undefined}>
    {fullScreen && <Pressable accessibilityRole="button" testID="android-purchase-back" onPress={() => router.back()} style={{ minHeight: 44, justifyContent: "center" }}>
      <Text style={{ color: colors.foreground }}>{back}</Text>
    </Pressable>}
    <View accessibilityRole="alert" testID="android-purchases-unavailable" style={{ borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 20, gap: 10 }}>
      <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 17 }}>{title}</Text>
      <Text style={{ color: colors.mutedForeground, lineHeight: 22 }}>{body}</Text>
    </View>
  </View>;
}
