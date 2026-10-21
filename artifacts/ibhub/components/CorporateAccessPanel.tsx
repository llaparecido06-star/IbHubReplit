import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useColors } from '@/hooks/useColors';
import { useCorporateAccess } from '@/hooks/useCorporateAccess';
import { corporateText } from '@/i18n/corporateText';

/** Read-only corporate membership. No financial contacts or prices are ever shown. */
export function CorporateAccessPanel() {
  const colors = useColors();
  const { i18n } = useTranslation();
  const { membership: m, loading, unavailable, refresh } = useCorporateAccess();
  const t = (k: string) => corporateText(i18n.language, k);
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(i18n.language);
  const box = [styles.card, { backgroundColor: '#fff', borderColor: colors.border }];
  if (!m) {
    if (loading || !unavailable) return null;
    return (
      <View style={box} testID="panel-corporate-access">
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{t('unavailable')}</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => void refresh()} style={{ marginTop: 8 }}>
          <Text style={{ color: colors.navy, fontWeight: '700' }}>{t('retry')}</Text>
        </TouchableOpacity>
      </View>
    );
  }
  const bar = (label: string, w: { credits_remaining: number; credits_total: number }, id: string) => (
    <View style={{ marginTop: 10 }} testID={`status-corporate-${id}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.navy, fontWeight: '700', fontSize: 13 }}>{label}</Text>
        <Text style={{ color: colors.navy, fontSize: 13 }}>{w.credits_remaining} {t('of')} {w.credits_total}</Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.border, marginTop: 4 }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.gold, width: `${w.credits_total > 0 ? Math.max(0, Math.min(100, (w.credits_remaining / w.credits_total) * 100)) : 0}%` }} />
      </View>
    </View>
  );
  return (
    <View style={box} testID="panel-corporate-access" accessibilityLabel={t('title')}>
      <Text style={{ color: colors.navy, fontWeight: '800', fontSize: 16 }}>{t('title')}</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 4 }}>{t('intro')}</Text>
      <Text style={styles.line}>{t('company')}: {m.company_name}</Text>
      <Text style={styles.line}>{t('plan')}: {m.plan_name} · {t('seat')} {m.seat_number}</Text>
      <Text style={styles.line}>{t('cycle')}: {fmt(m.cycle_start)} – {fmt(m.expires_at)}</Text>
      {bar(t('ai'), m.ai, 'ai')}
      {bar(t('reveal'), m.reveal, 'reveal')}
    </View>
  );
}
const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 14 },
  line: { fontSize: 13, marginTop: 6 },
});
