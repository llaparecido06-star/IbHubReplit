/**
 * admin/wine-import.tsx
 * Admin screen — Wine scoring import (mirrors the web WineImportPage).
 * Lets admins upload a TSV/CSV from Revista Adega, view import history,
 * and delete a source's wines + reviews.
 */
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Feather } from "@/components/ui/Icon";
import AdminDrawer from "@/components/AdminDrawer";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/backendConfig";
import { guardedFetch } from "@/services/api/_shared";

// ── Types ─────────────────────────────────────────────────────────────────────

interface ImportResult {
  wines_inserted: number;
  wines_updated: number;
  reviews_inserted: number;
  skipped: number;
}

interface HistoryEntry {
  source: string;
  review_count: number;
  wine_count: number;
  latest: string;
}

const EXPECTED_COLUMNS = [
  "Nome", "Produtor", "Safra", "Região", "País",
  "Data de Degustação", "Link", "Nota", "Resenha",
  "Teor Alcoólico", "Tipo", "Importador", "Preço Real",
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseTsvCsv(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return [];
  const first = lines[0];
  const delim = first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  return lines.map((l) => l.split(delim).map((c) => c.trim()));
}

// ── Main screen ───────────────────────────────────────────────────────────────

export default function AdminWineImportScreen() {
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const { session } = useAuth();

  const [drawerOpen, setDrawerOpen] = useState(false);

  // Import form
  const [source, setSource]         = useState("Revista Adega");
  const [fileName, setFileName]     = useState<string | null>(null);
  const [fileUri, setFileUri]       = useState<string | null>(null);
  const [preview, setPreview]       = useState<string[][]>([]);
  const [headerRow, setHeaderRow]   = useState<string[]>([]);
  const [importing, setImporting]   = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError]   = useState<string | null>(null);

  // History
  const [history, setHistory]             = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [deleteSource, setDeleteSource]   = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const topPad    = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : 20 + insets.bottom;

  const authHeader = useCallback(() => ({
    Authorization: `Bearer ${session?.access_token ?? ""}`,
  }), [session?.access_token]);

  // ── History ────────────────────────────────────────────────────────────────

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await guardedFetch(`${API_URL}/wines/import/history`, {
        headers: authHeader(),
      });
      if (res.ok) {
        const body = await res.json() as { history: HistoryEntry[] };
        setHistory(body.history ?? []);
      }
    } catch { /* silent */ } finally {
      setHistoryLoading(false);
    }
  }, [authHeader]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  // ── File picker ────────────────────────────────────────────────────────────

  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["text/plain", "text/csv", "text/tab-separated-values",
               "*/*"],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      setFileName(asset.name);
      setFileUri(asset.uri);
      setImportResult(null);
      setImportError(null);

      // Read a preview of the file
      const text = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      const rows = parseTsvCsv(text);
      if (rows.length) {
        setHeaderRow(rows[0]);
        setPreview(rows.slice(1, 4)); // first 3 data rows on mobile
      }
    } catch (e) {
      Alert.alert("Erro", "Não foi possível ler o arquivo.");
    }
  };

  // ── Import ─────────────────────────────────────────────────────────────────

  const handleImport = async () => {
    if (!fileUri || !fileName) return;
    setImporting(true);
    setImportError(null);
    setImportResult(null);

    try {
      // Build multipart form via FileSystem.uploadAsync
      const uploadResult = await FileSystem.uploadAsync(
        `${API_URL}/wines/import`,
        fileUri,
        {
          httpMethod: "POST",
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName: "file",
          headers: authHeader(),
          parameters: { source },
          mimeType: "text/plain",
        },
      );

      const body = JSON.parse(uploadResult.body) as ImportResult & { error?: string };
      if (uploadResult.status >= 400) {
        setImportError(body.error ?? `Erro ${uploadResult.status}`);
      } else {
        setImportResult(body);
        await loadHistory();
      }
    } catch {
      setImportError("Erro de conexão. Tente novamente.");
    } finally {
      setImporting(false);
    }
  };

  // ── Delete ─────────────────────────────────────────────────────────────────

  const confirmDelete = (src: string) => {
    Alert.alert(
      `Apagar "${src}"?`,
      "Isso remove todas as avaliações e vinhos sem outras avaliações importados por esta fonte. Esta ação não pode ser desfeita.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Apagar", style: "destructive",
          onPress: async () => {
            setDeleteLoading(true);
            try {
              const res = await guardedFetch(`${API_URL}/wines/import`, {
                method: "DELETE",
                headers: { ...authHeader(), "Content-Type": "application/json" },
                body: JSON.stringify({ source: src }),
              });
              if (res.ok) {
                setDeleteSource(null);
                await loadHistory();
              } else {
                const b = await res.json().catch(() => ({}));
                Alert.alert("Erro", (b as any).error ?? "Não foi possível apagar.");
              }
            } catch {
              Alert.alert("Erro", "Falha de conexão. Tente novamente.");
            }
            setDeleteLoading(false);
          },
        },
      ],
    );
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>

      {/* Header */}
      <View style={[styles.header, {
        paddingTop: topPad + 14,
        backgroundColor: "#fff",
        borderBottomColor: colors.border,
      }]}>
        <TouchableOpacity onPress={() => setDrawerOpen(true)}>
          <Feather name="menu" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>Avaliações de Vinhos</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >

        {/* ── Import card ── */}
        <View style={[styles.card, { backgroundColor: "#fff", borderColor: colors.border }]}>
          <View style={styles.cardHead}>
            <Feather name="upload" size={15} color={colors.gold} />
            <Text style={[styles.cardTitle, { color: colors.navy }]}>Importar Avaliações</Text>
          </View>
          <Text style={[styles.hint, { color: colors.mutedForeground }]}>
            Selecione um arquivo TSV/CSV exportado da Revista Adega (ou outra fonte) para importar vinhos e avaliações em lote.
          </Text>

          {/* Source label */}
          <View>
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>FONTE DAS AVALIAÇÕES</Text>
            <TextInput
              value={source}
              onChangeText={setSource}
              placeholder="Ex: Revista Adega"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.textInput, { borderColor: colors.border, color: colors.foreground }]}
            />
          </View>

          {/* File picker */}
          <View>
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>ARQUIVO TSV / CSV</Text>
            <TouchableOpacity
              onPress={pickFile}
              style={[styles.fileBtn, { borderColor: colors.border, backgroundColor: colors.muted }]}
            >
              <Feather name="file-text" size={16} color={colors.gold} />
              <Text style={{ flex: 1, fontSize: 13, color: fileName ? colors.foreground : colors.mutedForeground }}>
                {fileName ?? "Tocar para selecionar arquivo…"}
              </Text>
              <Feather name="chevron-right" size={14} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          {/* Preview */}
          {preview.length > 0 && (
            <View style={[styles.previewBox, { borderColor: colors.border }]}>
              <Text style={[styles.previewTitle, { color: colors.mutedForeground }]}>
                PRÉVIA — {preview.length} linhas
              </Text>
              {(headerRow.length ? headerRow : EXPECTED_COLUMNS).slice(0, 6).map((col, i) => (
                <View key={i} style={[styles.previewRow, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.previewCol, { color: colors.gold, width: 100 }]} numberOfLines={1}>{col}</Text>
                  {preview.slice(0, 2).map((row, ri) => (
                    <Text key={ri} style={[styles.previewCell, { color: colors.mutedForeground }]} numberOfLines={1}>
                      {row[i] ?? "—"}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          )}

          {/* Error */}
          {importError && (
            <View style={[styles.errorBox, { borderColor: "#dc2626" + "55" }]}>
              <Feather name="alert-triangle" size={14} color="#dc2626" />
              <Text style={[styles.errorText, { color: "#dc2626" }]}>{importError}</Text>
            </View>
          )}

          {/* Result */}
          {importResult && (
            <View style={[styles.resultBox, { borderColor: "#22c55e" + "44", backgroundColor: "#f0fdf4" }]}>
              <Text style={[styles.resultTitle, { color: "#15803d" }]}>✅ Importação concluída</Text>
              <View style={styles.resultStats}>
                <StatItem label="Inseridos"   value={importResult.wines_inserted}   color="#22c55e" />
                <StatItem label="Atualizados" value={importResult.wines_updated}    color={colors.gold} />
                <StatItem label="Avaliações"  value={importResult.reviews_inserted} color="#60a5fa" />
                <StatItem label="Ignorados"   value={importResult.skipped}          color="#f87171" />
              </View>
            </View>
          )}

          {/* Submit */}
          <TouchableOpacity
            onPress={handleImport}
            disabled={!fileUri || importing}
            style={[styles.importBtn, {
              backgroundColor: (!fileUri || importing) ? colors.muted : colors.gold,
              opacity: (!fileUri || importing) ? 0.7 : 1,
            }]}
          >
            {importing
              ? <ActivityIndicator size="small" color="#fff" />
              : <Feather name="upload-cloud" size={16} color="#fff" />
            }
            <Text style={[styles.importBtnText, { color: (!fileUri || importing) ? colors.mutedForeground : "#fff" }]}>
              {importing ? "Importando…" : "Importar"}
            </Text>
          </TouchableOpacity>
        </View>

        {/* ── Expected columns reference ── */}
        <View style={[styles.card, { backgroundColor: "#fff", borderColor: colors.border }]}>
          <View style={styles.cardHead}>
            <Feather name="columns" size={14} color={colors.gold} />
            <Text style={[styles.cardTitle, { color: colors.navy }]}>Colunas esperadas (em ordem)</Text>
          </View>
          <View style={styles.colsWrap}>
            {EXPECTED_COLUMNS.map((col, i) => (
              <View key={i} style={[styles.colPill, { backgroundColor: colors.muted, borderColor: colors.border }]}>
                <Text style={{ fontSize: 10, color: colors.mutedForeground }}>{i + 1}. {col}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* ── History card ── */}
        <View style={[styles.card, { backgroundColor: "#fff", borderColor: colors.border }]}>
          <View style={[styles.cardHead, { justifyContent: "space-between" }]}>
            <View style={styles.cardHead}>
              <Feather name="clock" size={14} color={colors.gold} />
              <Text style={[styles.cardTitle, { color: colors.navy }]}>Histórico de importações</Text>
            </View>
            <TouchableOpacity onPress={loadHistory} disabled={historyLoading} style={{ padding: 4 }}>
              {historyLoading
                ? <ActivityIndicator size="small" color={colors.gold} />
                : <Feather name="refresh-cw" size={14} color={colors.mutedForeground} />
              }
            </TouchableOpacity>
          </View>

          {historyLoading && !history.length ? (
            <ActivityIndicator size="small" color={colors.gold} style={{ marginVertical: 20 }} />
          ) : !history.length ? (
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Nenhuma importação oficial registrada.
            </Text>
          ) : (
            history.map((entry, i) => (
              <View
                key={entry.source}
                style={[
                  styles.historyRow,
                  { borderTopColor: colors.border },
                  i === 0 && { borderTopWidth: 0 },
                ]}
              >
                {/* Source + date */}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.historySource, { color: colors.navy }]}>🏅 {entry.source}</Text>
                  <Text style={[styles.historyDate, { color: colors.mutedForeground }]}>
                    {new Date(entry.latest).toLocaleDateString("pt-BR", {
                      day: "2-digit", month: "short", year: "numeric",
                    })}
                  </Text>
                </View>

                {/* Stats */}
                <View style={styles.historyStats}>
                  <View style={{ alignItems: "center" }}>
                    <Text style={[styles.statNum, { color: colors.gold }]}>{entry.wine_count}</Text>
                    <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>vinhos</Text>
                  </View>
                  <View style={{ alignItems: "center" }}>
                    <Text style={[styles.statNum, { color: "#60a5fa" }]}>{entry.review_count}</Text>
                    <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>aval.</Text>
                  </View>
                </View>

                {/* Delete */}
                <TouchableOpacity
                  onPress={() => confirmDelete(entry.source)}
                  disabled={deleteLoading}
                  style={[styles.deleteBtn, { borderColor: "#dc2626" + "55" }]}
                >
                  {deleteLoading
                    ? <ActivityIndicator size="small" color="#dc2626" />
                    : <Feather name="trash-2" size={14} color="#dc2626" />
                  }
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>

      </ScrollView>

      <AdminDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        activeRoute="/admin/wine-import"
      />
    </View>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatItem({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Text style={{ fontSize: 22, fontWeight: "900", color, lineHeight: 24 }}>{value}</Text>
      <Text style={{ fontSize: 10, color: "#666", marginTop: 2 }}>{label}</Text>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container:     { flex: 1 },
  header:        { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  headerTitle:   { fontSize: 16, fontWeight: "700" },
  card:          { borderRadius: 12, borderWidth: 1, padding: 16, gap: 12 },
  cardHead:      { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle:     { fontSize: 14, fontWeight: "700" },
  hint:          { fontSize: 13, lineHeight: 18 },
  fieldLabel:    { fontSize: 11, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 6 },
  textInput:     { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  fileBtn:       { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderStyle: "dashed", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 13 },
  previewBox:    { borderWidth: 1, borderRadius: 10, overflow: "hidden" },
  previewTitle:  { fontSize: 10, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", padding: 10, paddingBottom: 6 },
  previewRow:    { flexDirection: "row", paddingHorizontal: 10, paddingVertical: 5, borderBottomWidth: 1, gap: 8 },
  previewCol:    { fontSize: 11, fontWeight: "700" },
  previewCell:   { flex: 1, fontSize: 11 },
  errorBox:      { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 8, padding: 12 },
  errorText:     { flex: 1, fontSize: 13 },
  resultBox:     { borderWidth: 1, borderRadius: 10, padding: 16 },
  resultTitle:   { fontSize: 13, fontWeight: "700", marginBottom: 12 },
  resultStats:   { flexDirection: "row", justifyContent: "space-around" },
  importBtn:     { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, paddingVertical: 14 },
  importBtnText: { fontSize: 15, fontWeight: "800" },
  colsWrap:      { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  colPill:       { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1 },
  historyRow:    { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 14, marginTop: 2, borderTopWidth: 1 },
  historySource: { fontSize: 13, fontWeight: "700" },
  historyDate:   { fontSize: 11 },
  historyStats:  { flexDirection: "row", gap: 16 },
  statNum:       { fontSize: 17, fontWeight: "800", lineHeight: 19 },
  statLabel:     { fontSize: 10 },
  deleteBtn:     { width: 34, height: 34, borderRadius: 8, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  emptyText:     { fontSize: 13, textAlign: "center", paddingVertical: 16 },
});
