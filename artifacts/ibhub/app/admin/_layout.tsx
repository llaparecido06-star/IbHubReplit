import { Redirect, Stack } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { ActivityIndicator, View } from "react-native";

export default function AdminLayout() {
  const { profile, loading } = useAuth();
  const { isLoading: accessLoading, hasAnyAdminAccess } = useAdminAccess();

  if (loading || accessLoading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" color="#c9a84c" />
      </View>
    );
  }

  if (!profile?.is_admin && !hasAnyAdminAccess) {
    return <Redirect href="/(tabs)" />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
