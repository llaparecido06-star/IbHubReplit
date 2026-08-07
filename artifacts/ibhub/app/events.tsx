import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { Feather } from "@/components/ui/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import {
  fetchEvents,
  confirmAttendance,
  cancelAttendance,
  type AppEvent,
} from "@/services/api/events";

type Filter = "todos" | "presencial" | "online" | "meus";

const FILTERS: Filter[] = ["todos", "presencial", "online", "meus"];

function formatDate(dateStr: string): { day: string; month: string; time: string } {
  const d = new Date(dateStr);
  return {
    day:   d.toLocaleDateString("pt-BR", { day: "2-digit" }),
    month: d.toLocaleDateString("pt-BR", { month: "short" }),
    time:  d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
  };
}

function entryBadge(entry_type: string): string {
  if (entry_type === "gratuito") return "Gratuito";
  if (entry_type.startsWith("pago")) return "Pago";
  return entry_type;
}

export default function EventsScreen() {
  const { t }    = useTranslation();
  const colors   = useColors();
  const router   = useRouter();
  const insets   = useSafeAreaInsets();
  const { user } = useAuth();

  const [events,        setEvents]        = useState<AppEvent[]>([]);
  const [loading,       setLoading]       = useState(true);
  const [refreshing,    setRefreshing]    = useState(false);
  const [filter,        setFilter]        = useState<Filter>("todos");
  const [loadingRsvpId, setLoadingRsvpId] = useState<string | null>(null);

  const topPad    = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const data = await fetchEvents("", user?.id ?? "");
    setEvents(data);
    if (!silent) setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  useFocusEffect(useCallback(() => {
    load(true);
  }, [load]));

  const onRefresh = async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  };

  const filtered = events.filter((e) => {
    if (filter === "presencial") return e.location_type === "presencial";
    if (filter === "online")     return e.location_type === "online";
    if (filter === "meus")       return !!e.is_attending;
    return true;
  });

  const toggleRSVP = async (event: AppEvent) => {
    if (loadingRsvpId || !user?.id) return;
    setLoadingRsvpId(event.id);

    // Optimistic update
    setEvents((prev) =>
      prev.map((e) =>
        e.id === event.id
          ? {
              ...e,
              is_attending:  !e.is_attending,
              attendees_count: (e.attendees_count ?? 0) + (e.is_attending ? -1 : 1),
            }
          : e,
      ),
    );

    try {
      if (event.is_attending) {
        await cancelAttendance(event.id, user.id);
      } else {
        await confirmAttendance(event.id, user.id, event.user_id, event.title);
      }
    } catch {
      // Roll back on error
      setEvents((prev) =>
        prev.map((e) =>
          e.id === event.id
            ? {
                ...e,
                is_attending:  !e.is_attending,
                attendees_count: (e.attendees_count ?? 0) + (e.is_attending ? -1 : 1),
              }
            : e,
        ),
      );
    } finally {
      setLoadingRsvpId(null);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: topPad + 8,
            backgroundColor: colors.background,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <Pressable onPress={() => router.back()}>
          <Feather name="arrow-left" size={24} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>
          {t("events_screen.title", "Eventos")}
        </Text>
        {/* Placeholder for future create-event flow */}
        <View style={{ width: 24 }} />
      </View>

      {/* Filter pills */}
      <FlatList
        horizontal
        data={FILTERS}
        keyExtractor={(f) => f}
        renderItem={({ item: f }) => (
          <Pressable
            style={[
              styles.filterBtn,
              { backgroundColor: filter === f ? colors.navy : colors.secondary },
            ]}
            onPress={() => setFilter(f)}
          >
            <Text
              style={{
                color: filter === f ? colors.gold : colors.foreground,
                fontSize: 13,
                fontWeight: "700",
              }}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </Text>
          </Pressable>
        )}
        style={{ maxHeight: 52, borderBottomWidth: 1, borderBottomColor: colors.border }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}
        showsHorizontalScrollIndicator={false}
      />

      {/* Content */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.navy} size="large" />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.navy}
            />
          }
          renderItem={({ item }) => {
            const { day, month, time } = formatDate(item.start_date);
            const location = item.location_type === "online"
              ? (item.link ? "Online" : "Online")
              : (item.location ?? "—");

            return (
              <View
                style={[
                  styles.eventCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderRadius: colors.radius,
                  },
                ]}
              >
                {/* Date box */}
                <View style={[styles.dateBox, { backgroundColor: colors.navy }]}>
                  <Text style={{ color: colors.gold, fontSize: 22, fontWeight: "900" }}>
                    {day}
                  </Text>
                  <Text
                    style={{
                      color: colors.gold + "aa",
                      fontSize: 11,
                      fontWeight: "600",
                      textTransform: "uppercase",
                    }}
                  >
                    {month}
                  </Text>
                  <Text style={{ color: colors.gold + "88", fontSize: 10 }}>{time}</Text>
                </View>

                <View style={styles.eventInfo}>
                  {/* Badges */}
                  <View style={styles.eventTop}>
                    <Badge
                      label={entryBadge(item.entry_type)}
                      variant={item.entry_type === "gratuito" ? "success" : "gold"}
                      size="sm"
                    />
                    <Badge
                      label={item.location_type === "online" ? "Online" : "Presencial"}
                      variant={item.location_type === "online" ? "default" : "default"}
                      size="sm"
                    />
                  </View>

                  {/* Title */}
                  <Text
                    style={[styles.eventTitle, { color: colors.foreground }]}
                    numberOfLines={2}
                  >
                    {item.title}
                  </Text>

                  {/* Location */}
                  <View style={styles.eventMeta}>
                    <Feather name="map-pin" size={12} color={colors.mutedForeground} />
                    <Text
                      style={[styles.eventMetaText, { color: colors.mutedForeground }]}
                      numberOfLines={1}
                    >
                      {location}
                    </Text>
                  </View>

                  {/* Attendee count */}
                  <View style={styles.eventMeta}>
                    <Feather name="users" size={12} color={colors.mutedForeground} />
                    <Text style={[styles.eventMetaText, { color: colors.mutedForeground }]}>
                      {item.attendees_count ?? 0} {t("events_screen.confirmed", "confirmados")}
                    </Text>
                  </View>

                  {/* Organizer */}
                  {item.organizer?.full_name && (
                    <View style={styles.eventMeta}>
                      <Feather name="user" size={12} color={colors.mutedForeground} />
                      <Text
                        style={[styles.eventMetaText, { color: colors.mutedForeground }]}
                        numberOfLines={1}
                      >
                        {item.organizer.full_name}
                      </Text>
                    </View>
                  )}

                  {/* RSVP button */}
                  <Button
                    title={
                      item.is_attending
                        ? t("events_screen.rsvp_confirmed", "Confirmado ✓")
                        : t("events_screen.rsvp", "Confirmar presença")
                    }
                    onPress={() => toggleRSVP(item)}
                    variant={item.is_attending ? "outline" : "gold"}
                    size="sm"
                    loading={loadingRsvpId === item.id}
                    disabled={!!loadingRsvpId && loadingRsvpId !== item.id}
                    style={{ marginTop: 8, alignSelf: "flex-start" }}
                  />
                </View>
              </View>
            );
          }}
          contentContainerStyle={{
            padding: 16,
            rowGap: 12,
            paddingBottom: bottomPad + 40,
          }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Feather name="calendar" size={40} color={colors.mutedForeground} />
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                {t("events_screen.empty", "Nenhum evento encontrado")}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:     { flex: 1 },
  header:        {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1,
  },
  headerTitle:   { fontSize: 22, fontWeight: "800" },
  filterBtn:     { paddingVertical: 7, paddingHorizontal: 16, borderRadius: 20 },
  center:        { flex: 1, alignItems: "center", justifyContent: "center" },
  eventCard:     { flexDirection: "row", borderWidth: 1, overflow: "hidden" },
  dateBox:       { width: 64, alignItems: "center", justifyContent: "center", gap: 2, paddingVertical: 12 },
  eventInfo:     { flex: 1, padding: 14, gap: 5 },
  eventTop:      { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  eventTitle:    { fontSize: 15, fontWeight: "700", lineHeight: 21 },
  eventMeta:     { flexDirection: "row", alignItems: "center", gap: 5 },
  eventMetaText: { fontSize: 12, flex: 1 },
  empty:         { alignItems: "center", justifyContent: "center", paddingTop: 60, gap: 12 },
  emptyText:     { fontSize: 15 },
});
