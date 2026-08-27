import React, { type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { useMarketAiAccess } from "@/hooks/useMarketAiAccess";
import MarketAiComingSoon from "@/components/MarketAiComingSoon";

export default function MarketAiAccessGate({ children }: { children: ReactNode }) {
  const colors = useColors();
  const { hasAccess, isLoading, isUnavailable } = useMarketAiAccess();

  if (hasAccess) return <>{children}</>;

  if (isLoading || isUnavailable) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  if (!hasAccess) return <MarketAiComingSoon />;
  return null;
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});