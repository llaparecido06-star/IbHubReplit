import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import AdminDrawer from "@/components/AdminDrawer";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import { guardedFetch } from "@/services/api/_shared";
import { API_URL } from "@/constants/backendConfig";

const BASE_INVITE_URL = "https://www.ibhub.com.br/cadastro?ref=";

interface AdminProfile {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  email: string | null;
  is_admin?: boolean;
}

interface InviteLink {
  id: string;
  code: string;
  label: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  signups: number;
}

function UserAvatar({ uri, name, size = 40, colors }: {
  uri: string | null;
  name: string | null;
  size?: number;
  colors: ReturnType<typeof import("@/hooks/useColors").useColors>;
}) {
  const initials = (name ?? "?")
    .split(" ")
    .map((w) => w[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();

  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.gold + "22", alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: colors.gold, fontSize: size * 0.35, fontWeight: "700" }}>{initials}</Text>
    </View>
  );
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

export default function AdminAdminsScreen() {
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const { session } = useAuth();

  const [drawerOpen, setDrawerOpen] = useState(false);

  // ── Admins ──────────────────────────────────────────────────────────────
  const [admins, setAdmins]               = useState<AdminProfile[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(true);
  const [fetchError, setFetchError]       = useState<string | null>(null);

  const [searchQuery, setSearchQuery]     = useState("");
  const [searchResults, setSearchResults] = useState<AdminProfile[]>([]);
  const [searching, setSearching]         = useState(false);
  const [granting, setGranting]           = useState<string | null>(null);
  const [revoking, setRevoking]           = useState<string | null>(null);

  // ── Invite links ────────────────────────────────────────────────────────
  const [links, setLinks]               = useState<InviteLink[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(true);
  const [linkError, setLinkError]       = useState<string | null>(null);
  const [newLabel, setNewLabel]         = useState("");
  const [newCode, setNewCode]           = useState("");
  const [newDesc, setNewDesc]           = useState("");
  const [creating, setCreating]         = useState(false);
  const [createError, setCreateError]   = useState<string | null>(null);
  const [deletingId, setDeletingId]     = useState<string | null>(null);
  const [copiedCode, setCopiedCode]     = useState<string | null>(null);
  const [showForm, setShowForm]         = useState(false);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const topPad    = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 20 : 20 + insets.bottom;

  const authHeader = useCallback(() => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${session?.access_token ?? ""}`,
  }), [session?.access_token]);

  // ── Data loading ─────────────────────────────────────────────────────────
  const fetchAdmins = useCallback(async () => {
    setLoadingAdmins(true);
    setFetchError(null);
    try {
      const res = await guardedFetch(`${API_URL}/admin/admin-list`, { headers: authHeader() });
      if (res.ok) {
        const json = await res.json();
        setAdmins(json.admins ?? []);
      } else {
        const json = await res.json().catch(() => ({}));
        setFetchError(json.error ?? "Erro ao carregar admins.");
      }
    } catch {
      setFetchError("Falha de conexão.");
    }
    setLoadingAdmins(false);
  }, [authHeader]);

  const fetchLinks = useCallback(async () => {
    setLoadingLinks(true);
    setLinkError(null);
    try {
      const res = await guardedFetch(`${API_URL}/admin/invite-links`, { headers: authHeader() });
      if (res.ok) {
        const json = await res.json();
        setLinks(json.links ?? []);
      } else {
        const json = await res.json().catch(() => ({}));
        setLinkError(json.error ?? "Erro ao carregar links.");
      }
    } catch {
      setLinkError("Falha de conexão.");
    }
    setLoadingLinks(false);
  }, [authHeader]);

  useEffect(() => { fetchAdmins(); fetchLinks(); }, [fetchAdmins, fetchLinks]);

  // ── Admin search ──────────────────────────────────────────────────────────
  const runSearch = useCallback(async (q: string) => {
    if (q.trim().length < 2) { setSearchResults([]); return; }
    setSearching(true);
    try {
      const res = await guardedFetch(`${API_URL}/admin/search-users?q=${encodeURIComponent(q.trim())}`, { headers: authHeader() });
      if (res.ok) {
        const json = await res.json();
        setSearchResults(json.users ?? []);
      }
    } catch {}
    setSearching(false);
  }, [authHeader]);

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => runSearch(text), 400);
  };

  const handleGrant = async (user: AdminProfile) => {
    if (granting) return;
    Alert.alert(
      "Conceder acesso admin",
      `Deseja conceder acesso ao painel administrativo para ${user.full_name ?? user.email ?? "este usuário"}?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Confirmar",
          onPress: async () => {
            setGranting(user.id);
            try {
              const res = await guardedFetch(`${API_URL}/admin/grant-admin`, {
                method: "POST",
                headers: authHeader(),
                body: JSON.stringify({ userId: user.id }),
              });
              const json = await res.json();
              if (res.ok) {
                Alert.alert("Sucesso", `${user.full_name ?? "Usuário"} agora é administrador.`);
                setSearchQuery("");
                setSearchResults([]);
                fetchAdmins();
              } else {
                Alert.alert("Erro", json.error ?? "Não foi possível conceder acesso.");
              }
            } catch {
              Alert.alert("Erro", "Falha de conexão. Tente novamente.");
            }
            setGranting(null);
          },
        },
      ],
    );
  };

  const handleRevoke = async (user: AdminProfile) => {
    if (revoking) return;
    Alert.alert(
      "Revogar acesso admin",
      `Deseja remover o acesso administrativo de ${user.full_name ?? user.email ?? "este usuário"}?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Revogar",
          style: "destructive",
          onPress: async () => {
            setRevoking(user.id);
            try {
              const res = await guardedFetch(`${API_URL}/admin/revoke-admin`, {
                method: "POST",
                headers: authHeader(),
                body: JSON.stringify({ userId: user.id }),
              });
              const json = await res.json();
              if (res.ok) {
                Alert.alert("Pronto", `Acesso revogado com sucesso.`);
                fetchAdmins();
              } else {
                Alert.alert("Erro", json.error ?? "Não foi possível revogar o acesso.");
              }
            } catch {
              Alert.alert("Erro", "Falha de conexão. Tente novamente.");
            }
            setRevoking(null);
          },
        },
      ],
    );
  };

  // ── Invite link CRUD ──────────────────────────────────────────────────────
  const handleCreateLink = async () => {
    if (!newLabel.trim()) { setCreateError("Nome da campanha é obrigatório."); return; }
    setCreating(true);
    setCreateError(null);
    try {
      const res = await guardedFetch(`${API_URL}/admin/invite-links`, {
        method: "POST",
        headers: authHeader(),
        body: JSON.stringify({ label: newLabel.trim(), code: newCode.trim() || undefined, description: newDesc.trim() || undefined }),
      });
      const json = await res.json();
      if (res.ok) {
        setNewLabel(""); setNewCode(""); setNewDesc("");
        setShowForm(false);
        fetchLinks();
      } else {
        setCreateError(json.error ?? "Erro ao criar link.");
      }
    } catch {
      setCreateError("Falha de conexão.");
    }
    setCreating(false);
  };

  const handleDeleteLink = (link: InviteLink) => {
    Alert.alert(
      "Excluir link",
      `Excluir "${link.label}" (${link.code})?\n\n${link.signups} cadastro(s) já usaram este link. O histórico é preservado.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: async () => {
            setDeletingId(link.id);
            try {
              const res = await guardedFetch(`${API_URL}/admin/invite-links/${link.id}`, {
                method: "DELETE",
                headers: authHeader(),
              });
              if (res.ok) fetchLinks();
              else {
                const json = await res.json().catch(() => ({}));
                Alert.alert("Erro", json.error ?? "Não foi possível excluir.");
              }
            } catch {
              Alert.alert("Erro", "Falha de conexão.");
            }
            setDeletingId(null);
          },
        },
      ],
    );
  };

  const copyLink = async (code: string) => {
    const url = `${BASE_INVITE_URL}${code}`;
    await Clipboard.setStringAsync(url);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2200);
  };

  const adminIds = new Set(admins.map(a => a.id));
  const filteredResults = searchResults.filter(u => !adminIds.has(u.id));
  const totalSignups = links.reduce((s, l) => s + l.signups, 0);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => setDrawerOpen(true)}>
          <Feather name="menu" size={22} color={colors.navy} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.navy }]}>Admins</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, rowGap: 14, paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.heroTitle, { color: colors.navy }]}>Gestão de Administradores</Text>

        {/* ── Conceder Acesso ── */}
        <View style={[styles.card, { backgroundColor: "#fff", borderColor: colors.border }]}>
          <View style={styles.cardHead}>
            <Feather name="user-plus" size={15} color={colors.gold} />
            <Text style={[styles.cardTitle, { color: colors.navy }]}>Conceder Acesso de Admin</Text>
          </View>
          <Text style={[styles.hint, { color: colors.mutedForeground }]}>
            Pesquise por nome, usuário ou e-mail de um usuário já cadastrado para conceder acesso ao painel.
          </Text>
          <View style={[styles.searchRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
            <Feather name="search" size={16} color={colors.mutedForeground} />
            <TextInput
              style={[styles.searchInput, { color: colors.foreground }]}
              placeholder="Buscar usuário..."
              placeholderTextColor={colors.mutedForeground}
              value={searchQuery}
              onChangeText={handleSearchChange}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searching && <ActivityIndicator size="small" color={colors.gold} />}
          </View>

          {filteredResults.length > 0 && (
            <View style={[styles.resultList, { borderColor: colors.border }]}>
              {filteredResults.map((user, i) => (
                <View
                  key={user.id}
                  style={[styles.resultRow, { borderBottomColor: colors.border }, i < filteredResults.length - 1 && { borderBottomWidth: 1 }]}
                >
                  <UserAvatar uri={user.avatar_url} name={user.full_name} size={36} colors={colors} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.userName, { color: colors.navy }]}>{user.full_name ?? user.username ?? "Usuário"}</Text>
                    {user.email && <Text style={[styles.userEmail, { color: colors.mutedForeground }]}>{user.email}</Text>}
                  </View>
                  <TouchableOpacity
                    style={[styles.grantBtn, { backgroundColor: colors.gold, opacity: granting === user.id ? 0.6 : 1 }]}
                    onPress={() => handleGrant(user)}
                    disabled={granting === user.id}
                  >
                    {granting === user.id
                      ? <ActivityIndicator size="small" color="#fff" />
                      : <Text style={styles.grantBtnText}>Conceder</Text>
                    }
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          {searchQuery.length >= 2 && !searching && filteredResults.length === 0 && (
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Nenhum usuário encontrado ou já é admin.</Text>
          )}
        </View>

        {/* ── Administradores Ativos ── */}
        <View style={[styles.card, { backgroundColor: "#fff", borderColor: colors.border }]}>
          <View style={styles.cardHead}>
            <Feather name="shield" size={15} color={colors.gold} />
            <Text style={[styles.cardTitle, { color: colors.navy }]}>Administradores Ativos</Text>
          </View>

          {loadingAdmins ? (
            <ActivityIndicator size="small" color={colors.gold} />
          ) : fetchError ? (
            <Text style={[styles.emptyText, { color: "#e74c3c" }]}>{fetchError}</Text>
          ) : admins.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Nenhum admin encontrado.</Text>
          ) : (
            admins.map((admin, i) => (
              <View
                key={admin.id}
                style={[styles.adminRow, { borderBottomColor: colors.border }, i < admins.length - 1 && { borderBottomWidth: 1 }]}
              >
                <UserAvatar uri={admin.avatar_url} name={admin.full_name} size={40} colors={colors} />
                <View style={{ flex: 1 }}>
                  <View style={styles.adminNameRow}>
                    <Text style={[styles.adminName, { color: colors.navy }]}>{admin.full_name ?? admin.username ?? "Admin"}</Text>
                    <View style={[styles.adminBadge, { backgroundColor: colors.gold }]}>
                      <Text style={styles.adminBadgeText}>ADMIN</Text>
                    </View>
                  </View>
                  {admin.email ? (
                    <Text style={[styles.adminEmail, { color: colors.mutedForeground }]}>{admin.email}</Text>
                  ) : admin.username ? (
                    <Text style={[styles.adminEmail, { color: colors.mutedForeground }]}>@{admin.username}</Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  style={[styles.revokeBtn, { borderColor: "#dc2626", opacity: revoking === admin.id ? 0.5 : 1 }]}
                  onPress={() => handleRevoke(admin)}
                  disabled={revoking === admin.id}
                >
                  {revoking === admin.id
                    ? <ActivityIndicator size="small" color="#dc2626" />
                    : <Feather name="user-x" size={14} color="#dc2626" />
                  }
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>

        {/* ── Links de Convite ── */}
        <View style={[styles.card, { backgroundColor: "#fff", borderColor: colors.border }]}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={styles.cardHead}>
              <Feather name="link" size={15} color={colors.gold} />
              <Text style={[styles.cardTitle, { color: colors.navy }]}>Links de Convite</Text>
            </View>
            {/* stats pills */}
            {links.length > 0 && (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={[styles.statPill, { backgroundColor: colors.gold + "15", borderColor: colors.gold + "40" }]}>
                  <Text style={[styles.statNum, { color: colors.gold }]}>{links.length}</Text>
                  <Text style={[styles.statLbl, { color: colors.mutedForeground }]}>links</Text>
                </View>
                <View style={[styles.statPill, { backgroundColor: "#f0fdf4", borderColor: "#bbf7d0" }]}>
                  <Text style={[styles.statNum, { color: "#16a34a" }]}>{totalSignups}</Text>
                  <Text style={[styles.statLbl, { color: colors.mutedForeground }]}>cadastros</Text>
                </View>
              </View>
            )}
          </View>
          <Text style={[styles.hint, { color: colors.mutedForeground }]}>
            Crie links rastreáveis por campanha — Instagram, WhatsApp, eventos etc. Cada link conta quantos usuários se cadastraram por ele.
          </Text>

          {/* Toggle form */}
          <TouchableOpacity
            style={[styles.newLinkBtn, { backgroundColor: showForm ? colors.background : colors.gold, borderColor: showForm ? colors.border : colors.gold }]}
            onPress={() => { setShowForm(v => !v); setCreateError(null); }}
          >
            <Feather name={showForm ? "x" : "plus"} size={14} color={showForm ? colors.mutedForeground : "#fff"} />
            <Text style={[styles.newLinkBtnText, { color: showForm ? colors.mutedForeground : "#fff" }]}>
              {showForm ? "Cancelar" : "Novo link"}
            </Text>
          </TouchableOpacity>

          {/* Create form */}
          {showForm && (
            <View style={[styles.formBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.formLabel, { color: colors.mutedForeground }]}>NOME DA CAMPANHA *</Text>
              <TextInput
                style={[styles.formInput, { borderColor: colors.border, color: colors.foreground, backgroundColor: "#fff" }]}
                placeholder="ex: Instagram Bio, WhatsApp Grupo, Evento SP"
                placeholderTextColor={colors.mutedForeground}
                value={newLabel}
                onChangeText={setNewLabel}
              />
              <Text style={[styles.formLabel, { color: colors.mutedForeground, marginTop: 10 }]}>CÓDIGO PERSONALIZADO (opcional — gerado automaticamente se vazio)</Text>
              <TextInput
                style={[styles.formInput, styles.codeInput, { borderColor: colors.border, color: colors.gold, backgroundColor: "#fff" }]}
                placeholder="ex: LINKEDIN2025"
                placeholderTextColor={colors.mutedForeground}
                value={newCode}
                onChangeText={t => setNewCode(t.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20))}
                autoCapitalize="characters"
                autoCorrect={false}
              />
              <Text style={[styles.formLabel, { color: colors.mutedForeground, marginTop: 10 }]}>NOTAS INTERNAS (opcional)</Text>
              <TextInput
                style={[styles.formInput, { borderColor: colors.border, color: colors.foreground, backgroundColor: "#fff" }]}
                placeholder="ex: Bio do perfil atualizada em agosto"
                placeholderTextColor={colors.mutedForeground}
                value={newDesc}
                onChangeText={setNewDesc}
              />
              {createError && (
                <Text style={{ fontSize: 12, color: "#dc2626", marginTop: 8 }}>{createError}</Text>
              )}
              <TouchableOpacity
                style={[styles.createBtn, { backgroundColor: creating || !newLabel.trim() ? colors.border : colors.gold }]}
                onPress={handleCreateLink}
                disabled={creating || !newLabel.trim()}
              >
                {creating
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Text style={styles.createBtnText}>Criar link</Text>
                }
              </TouchableOpacity>
            </View>
          )}

          {/* Links list */}
          {loadingLinks ? (
            <ActivityIndicator size="small" color={colors.gold} style={{ marginTop: 8 }} />
          ) : linkError ? (
            <Text style={{ fontSize: 13, color: "#dc2626", marginTop: 4 }}>{linkError}</Text>
          ) : links.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.mutedForeground, marginTop: 4 }]}>
              Nenhum link criado ainda. Crie o primeiro acima.
            </Text>
          ) : (
            <View style={{ gap: 10, marginTop: 4 }}>
              {links.map((link) => {
                const copied = copiedCode === link.code;
                const url = `${BASE_INVITE_URL}${link.code}`;
                return (
                  <View key={link.id} style={[styles.linkRow, { borderColor: colors.border }]}>
                    {/* Signups badge */}
                    <View style={[styles.signupBadge, { backgroundColor: link.signups > 0 ? "#f0fdf4" : colors.background, borderColor: link.signups > 0 ? "#bbf7d0" : colors.border }]}>
                      <Text style={[styles.signupNum, { color: link.signups > 0 ? "#16a34a" : colors.mutedForeground }]}>{link.signups}</Text>
                      <Text style={[styles.signupLbl, { color: colors.mutedForeground }]}>cadastros</Text>
                    </View>

                    {/* Label + code */}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.linkLabel, { color: colors.navy }]} numberOfLines={1}>{link.label}</Text>
                      {link.description ? (
                        <Text style={[styles.linkDesc, { color: colors.mutedForeground }]} numberOfLines={1}>{link.description}</Text>
                      ) : null}
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 }}>
                        <View style={[styles.codePill, { backgroundColor: colors.gold + "18" }]}>
                          <Text style={[styles.codeText, { color: colors.gold }]}>{link.code}</Text>
                        </View>
                        <Text style={[styles.linkDate, { color: colors.mutedForeground }]}>{fmtDate(link.created_at)}</Text>
                      </View>
                    </View>

                    {/* Actions */}
                    <View style={{ gap: 6 }}>
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: copied ? "#f0fdf4" : colors.background, borderColor: copied ? "#bbf7d0" : colors.border }]}
                        onPress={() => copyLink(link.code)}
                      >
                        <Feather name={copied ? "check" : "copy"} size={14} color={copied ? "#16a34a" : colors.mutedForeground} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: "#fef2f2", borderColor: "#fca5a5", opacity: deletingId === link.id ? 0.5 : 1 }]}
                        onPress={() => handleDeleteLink(link)}
                        disabled={deletingId === link.id}
                      >
                        {deletingId === link.id
                          ? <ActivityIndicator size="small" color="#dc2626" />
                          : <Feather name="trash-2" size={14} color="#dc2626" />
                        }
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <AdminDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} activeRoute="/admin/admins" />
    </View>
  );
}

const styles = StyleSheet.create({
  container:      { flex: 1 },
  header:         { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  headerTitle:    { fontSize: 18, fontWeight: "700" },
  heroTitle:      { fontSize: 22, fontWeight: "800" },
  card:           { borderRadius: 12, borderWidth: 1, padding: 16, gap: 12 },
  cardHead:       { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle:      { fontSize: 15, fontWeight: "700" },
  hint:           { fontSize: 13, lineHeight: 18 },
  searchRow:      { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  searchInput:    { flex: 1, fontSize: 14 },
  resultList:     { borderWidth: 1, borderRadius: 10, overflow: "hidden" },
  resultRow:      { flexDirection: "row", alignItems: "center", gap: 10, padding: 10 },
  userName:       { fontSize: 14, fontWeight: "600" },
  userEmail:      { fontSize: 12, marginTop: 1 },
  grantBtn:       { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  grantBtnText:   { color: "#fff", fontSize: 13, fontWeight: "700" },
  adminRow:       { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  adminNameRow:   { flexDirection: "row", alignItems: "center", gap: 6 },
  adminName:      { fontSize: 14, fontWeight: "600" },
  adminBadge:     { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  adminBadgeText: { color: "#fff", fontSize: 9, fontWeight: "800", letterSpacing: 0.5 },
  adminEmail:     { fontSize: 12, marginTop: 2 },
  revokeBtn:      { width: 32, height: 32, borderRadius: 8, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  emptyText:      { fontSize: 13 },
  // invite link specific
  statPill:       { alignItems: "center", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1 },
  statNum:        { fontSize: 15, fontWeight: "900" },
  statLbl:        { fontSize: 10, fontWeight: "600" },
  newLinkBtn:     { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 9, borderWidth: 1 },
  newLinkBtnText: { fontSize: 13, fontWeight: "700" },
  formBox:        { borderRadius: 10, borderWidth: 1, padding: 14 },
  formLabel:      { fontSize: 10, fontWeight: "700", letterSpacing: 0.5 },
  formInput:      { marginTop: 4, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13 },
  codeInput:      { fontFamily: Platform.OS === "ios" ? "Courier" : "monospace", fontWeight: "700" },
  createBtn:      { marginTop: 12, borderRadius: 9, paddingVertical: 11, alignItems: "center" },
  createBtnText:  { color: "#fff", fontSize: 14, fontWeight: "700" },
  linkRow:        { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderWidth: 1, borderRadius: 12 },
  signupBadge:    { minWidth: 52, alignItems: "center", paddingVertical: 6, paddingHorizontal: 4, borderRadius: 8, borderWidth: 1 },
  signupNum:      { fontSize: 17, fontWeight: "900" },
  signupLbl:      { fontSize: 9, fontWeight: "600" },
  linkLabel:      { fontSize: 14, fontWeight: "700" },
  linkDesc:       { fontSize: 12, marginTop: 1 },
  codePill:       { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5 },
  codeText:       { fontSize: 11, fontWeight: "800", fontFamily: Platform.OS === "ios" ? "Courier" : "monospace" },
  linkDate:       { fontSize: 11 },
  actionBtn:      { width: 32, height: 32, borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
