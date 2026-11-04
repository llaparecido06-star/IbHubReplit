import React, { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRenameMarketAiSession } from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";

interface Props {
  item: { id: string; title: string };
  token: string;
  onClose: () => void;
  onSaved: (id: string, title: string) => void;
}

export function MarketAiSessionRename({ item, token, onClose, onSaved }: Props) {
  const colors = useColors();
  const [draft, setDraft] = useState(item.title);
  const [error, setError] = useState("");
  const mutation = useRenameMarketAiSession({ request: { headers: { Authorization: `Bearer ${token}` } } });
  async function save() {
    if (mutation.isPending || !draft.trim()) return;
    setError("");
    try {
      const saved = await mutation.mutateAsync({ id: item.id, data: { title: draft.trim() } });
      onSaved(saved.id, saved.title);
      onClose();
    } catch { setError("Não foi possível confirmar o novo nome. Tente novamente."); }
  }
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!mutation.isPending) onClose(); }}>
      <KeyboardAvoidingView style={[styles.overlay, { backgroundColor: `${colors.foreground}80` }]} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View accessibilityViewIsModal style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.foreground }]}>Renomear conversa</Text>
          <TextInput autoFocus selectTextOnFocus value={draft} onChangeText={setDraft} maxLength={120}
            editable={!mutation.isPending} returnKeyType="done" onSubmitEditing={save}
            accessibilityLabel="Novo nome da conversa" placeholder="Nome da conversa" placeholderTextColor={colors.mutedForeground}
            style={[styles.input, { borderColor: colors.border, color: colors.foreground }]} />
          {error ? <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{error}</Text> : null}
          <View style={styles.actions}>
            <Pressable disabled={mutation.isPending} onPress={onClose} accessibilityRole="button"
              style={[styles.button, { borderColor: colors.border }]}>
              <Text style={{ color: colors.foreground }}>Cancelar</Text>
            </Pressable>
            <Pressable disabled={mutation.isPending || !draft.trim()} onPress={save} accessibilityRole="button"
              style={[styles.button, { backgroundColor: colors.gold, borderColor: colors.gold, opacity: mutation.isPending || !draft.trim() ? 0.5 : 1 }]}>
              {mutation.isPending ? <ActivityIndicator color={colors.foreground} /> : <Text style={{ color: colors.foreground, fontWeight: "700" }}>Salvar</Text>}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  card: { width: "100%", maxWidth: 440, borderWidth: 1, borderRadius: 16, padding: 20, gap: 16 },
  title: { fontSize: 18, fontWeight: "700" },
  input: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 16 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 12 },
  button: { minHeight: 44, minWidth: 90, padding: 12, borderWidth: 1, borderRadius: 8, alignItems: "center", justifyContent: "center" },
});
