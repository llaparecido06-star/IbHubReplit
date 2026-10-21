import React, { useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useColors } from '@/hooks/useColors';
import { useIndividualGuest } from '@/hooks/useIndividualGuest';
import { guestText, guestDate } from '@/i18n/guestText';
import { sharedVersion, type GuestAction } from '@/services/individualGuestTypes';

interface Confirm { action: GuestAction; id: string; version: number; kind: 'revoke' | 'leave' }
interface Op { action: GuestAction; id: string; version: number; username?: string }

export function GuestBenefitPanel() {
  const colors = useColors();
  const { i18n } = useTranslation();
  const L = i18n.language;
  const tx = (k: string, v?: Record<string, string | number>) => guestText(L, k, v);
  const { status, loading, unavailable, busy, message, refresh, run, hasPending } = useIndividualGuest();
  const [username, setUsername] = useState('');
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [lastOp, setLastOp] = useState<Op | null>(null);

  const go = (action: GuestAction, id: string, version: number, u?: string) => {
    setLastOp({ action, id, version, username: u });
    void run(action, id, version, u);
  };
  const card = [styles.card, { backgroundColor: '#fff', borderColor: colors.border }];
  const Btn = ({ label, onPress, primary, testID }: { label: string; onPress: () => void; primary?: boolean; testID?: string }) => (
    <TouchableOpacity testID={testID} accessibilityRole="button" disabled={busy} onPress={onPress}
      style={[styles.btn, { backgroundColor: primary ? colors.gold : '#fff', borderColor: primary ? colors.gold : colors.border, opacity: busy ? 0.6 : 1 }]}>
      <Text style={[styles.btnText, { color: colors.navy }]}>{label}</Text>
    </TouchableOpacity>
  );

  if (loading) return <View style={{ height: 72, borderRadius: 14, backgroundColor: colors.border + '55' }}><ActivityIndicator style={{ marginTop: 24 }} color={colors.gold} /></View>;
  if (!status) {
    if (!unavailable) return null;
    return (
      <View style={card} accessibilityRole="alert">
        <Text style={[styles.body, { color: colors.mutedForeground }]}>{tx('unavailable')}</Text>
        <Btn label={tx('retry')} onPress={() => void refresh()} />
      </View>
    );
  }
  const { owned, incoming, shared } = status;
  if (!owned && incoming.length === 0 && !shared) return null;

  return (
    <View style={{ gap: 12 }} testID="guest-benefit-panel">
      {unavailable && (
        <View style={card}>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{tx('unavailable')}</Text>
          <Btn label={tx('retry')} onPress={() => void refresh()} />
        </View>
      )}
      {message && (
        <View accessibilityRole={message.error ? 'alert' : undefined} style={[styles.card, { backgroundColor: message.error ? '#fee2e2' : '#d1fae5', borderColor: 'transparent' }]}>
          <Text style={[styles.body, { color: message.error ? '#b91c1c' : '#047857' }]}>{tx(message.key)}</Text>
          {message.key === 'conflict' && <Btn label={tx('reload')} onPress={() => void refresh()} />}
          {message.retry && !!lastOp && hasPending && <Btn label={tx('retry_op')} onPress={() => go(lastOp.action, lastOp.id, lastOp.version, lastOp.username)} />}
        </View>
      )}

      {incoming.map(inv => (
        <View key={inv.id} style={[styles.card, { backgroundColor: '#fff', borderColor: colors.gold }]}>
          <Text style={[styles.title, { color: colors.navy }]}>{tx('incoming_title')}</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{tx('incoming_body', { user: inv.owner_username })} {tx('expires', { date: guestDate(L, inv.invitation_expires_at) })}</Text>
          <View style={styles.row}>
            <Btn primary testID="guest-accept" label={tx('accept')} onPress={() => go('accept', inv.id, inv.version)} />
            <Btn testID="guest-decline" label={tx('decline')} onPress={() => go('decline', inv.id, inv.version)} />
          </View>
        </View>
      ))}

      {shared && (
        <View style={card}>
          <Text style={[styles.title, { color: colors.navy }]}>{tx('shared_title', { user: shared.owner_username })}</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{tx('shared_body', { user: shared.owner_username })}</Text>
          {sharedVersion(shared) === null
            ? <Text testID="guest-leave-unavailable" style={[styles.body, { color: colors.mutedForeground }]}>{tx('unavailable')}</Text>
            : <Btn testID="guest-leave" label={tx('leave')} onPress={() => setConfirm({ action: 'leave', id: shared.id, version: sharedVersion(shared) as number, kind: 'leave' })} />}
        </View>
      )}

      {owned && (
        <View style={card}>
          <Text style={[styles.title, { color: colors.navy }]}>{tx('title')}</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{tx('intro')}</Text>
          <Text style={[styles.state, { color: colors.navy }]}>
            {tx(`state_${owned.state}`)}{owned.guest_username ? `  ·  ${tx('guest')}: @${owned.guest_username}` : ''}
          </Text>
          {owned.state === 'pending' && !!owned.invitation_expires_at && <Text style={[styles.body, { color: colors.mutedForeground }]}>{tx('expires', { date: guestDate(L, owned.invitation_expires_at) })}</Text>}
          {owned.state === 'active' && !!owned.access_until && <Text style={[styles.body, { color: colors.mutedForeground }]}>{tx('until', { date: guestDate(L, owned.access_until) })}</Text>}
          {owned.state === 'ready' && (
            <View style={{ gap: 8 }}>
              <Text style={[styles.body, { color: colors.mutedForeground }]}>{tx('how')}</Text>
              <TextInput value={username} onChangeText={setUsername} placeholder={tx('username')} placeholderTextColor={colors.mutedForeground}
                autoCapitalize="none" autoCorrect={false} maxLength={64} testID="guest-username-input"
                style={[styles.input, { borderColor: colors.border, color: colors.foreground }]} />
              <Btn primary testID="guest-invite" label={busy ? tx('inviting') : tx('invite')}
                onPress={() => { const u = username.trim().replace(/^@/, ''); if (u) go('invite', owned.id, owned.version, u); }} />
            </View>
          )}
          {(owned.state === 'pending' || owned.state === 'active') && (
            <Btn testID="guest-revoke" label={owned.state === 'pending' ? tx('cancel_invite') : tx('revoke')}
              onPress={() => setConfirm({ action: 'revoke', id: owned.id, version: owned.version, kind: 'revoke' })} />
          )}
        </View>
      )}

      <Modal testID="guest-confirm-dialog" visible={!!confirm} transparent animationType="fade" onRequestClose={() => setConfirm(null)}>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { backgroundColor: '#fff' }]}>
            <Text style={[styles.title, { color: colors.navy }]}>{tx(confirm?.kind === 'leave' ? 'leave_title' : 'revoke_title')}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{tx(confirm?.kind === 'leave' ? 'leave_body' : 'revoke_body')}</Text>
            <View style={styles.row}>
              <Btn testID="guest-confirm-cancel" label={tx('cancel')} onPress={() => setConfirm(null)} />
              <Btn primary testID="guest-confirm-accept" label={tx('confirm')} onPress={() => { const c = confirm; setConfirm(null); if (c) go(c.action, c.id, c.version); }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  title: { fontSize: 16, fontWeight: '800' },
  body: { fontSize: 13, lineHeight: 19 },
  state: { fontSize: 12, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  btn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center' },
  btnText: { fontSize: 13, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  sheet: { borderRadius: 18, padding: 20, gap: 12 },
});
