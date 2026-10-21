import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, ScrollView } from 'react-native';
import { Feather } from '@/components/ui/Icon';
import { useColors } from '@/hooks/useColors';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { corporateText } from '@/i18n/corporateText';
import { guestText } from '@/i18n/guestText';
import type { WalletOptionsResponse, WalletOption } from '@/hooks/useCompanyWallet';

interface Props {
  options: WalletOptionsResponse | null;
  selectedWalletId: string | null;
  onSelect: (walletId: string | null) => void | Promise<void>;
  disabled?: boolean;
  error?: string | null;
  isBlocked?: boolean;
  onRetry?: () => void | Promise<void>;
}

export function CompanyWalletSelector({ options, selectedWalletId, onSelect, disabled, error, isBlocked, onRetry }: Props) {
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const walletLabel = (w: WalletOption) => w.kind === 'individual_guest' ? guestText(i18n.language, 'wallet_shared') : w.kind === 'corporate' ? `${corporateText(i18n.language, 'wallet')}: ${w.company_name}` : w.company_name;
  const [modalVisible, setModalVisible] = useState(false);
  const insets = useSafeAreaInsets();

  if (!error && !selectedWalletId && (!options || options.wallets.length === 0)) {
    return null; // Don't show selector if user has no companies that can share credits
  }

  const hasSpendableWallets = options?.wallets.some(w => w.can_spend) ?? false;
  if (!error && !selectedWalletId && !hasSpendableWallets) return null;

  const selectedWallet = selectedWalletId ? options?.wallets.find(w => w.company_id === selectedWalletId) : null;
  const activeName = selectedWalletId
    ? (selectedWallet ? walletLabel(selectedWallet) : guestText(i18n.language, 'wallet_unavailable'))
    : t('wallet.personal', { defaultValue: 'Conta Pessoal' });
  const showWalletWarning = !!error || !!isBlocked;

  return (
    <>
      <View style={styles.wrapper}>
        <TouchableOpacity
          style={[styles.container, { backgroundColor: showWalletWarning ? colors.destructive + '12' : colors.gold + '15', borderColor: showWalletWarning ? colors.destructive + '40' : colors.gold + '40', opacity: disabled ? 0.6 : 1 }]}
          onPress={() => !disabled && setModalVisible(true)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={activeName}
        >
          <Feather name={showWalletWarning ? "alert-circle" : (selectedWalletId ? "briefcase" : "user")} size={14} color={showWalletWarning ? colors.destructive : colors.gold} />
          <Text style={[styles.text, { color: showWalletWarning ? colors.destructive : colors.gold }]} numberOfLines={1}>{activeName}</Text>
          <Feather name="chevron-down" size={14} color={showWalletWarning ? colors.destructive : colors.gold} />
        </TouchableOpacity>
        {showWalletWarning && (
          <View style={[styles.warning, { backgroundColor: colors.card, borderColor: colors.destructive + '35' }]}>
            <Text style={[styles.warningText, { color: colors.foreground }]}>
              {error ?? (isBlocked
                ? t('wallet.blocked_notice', { defaultValue: 'A carteira não pôde ser validada. O envio está bloqueado para evitar cobrar a conta errada.' })
                : t('wallet.refresh_notice', { defaultValue: 'Não foi possível atualizar as carteiras empresariais.' }))}
            </Text>
            <View style={styles.warningActions}>
              {!!onRetry && (
                <TouchableOpacity
                  onPress={() => { void onRetry(); }}
                  disabled={disabled}
                  accessibilityRole="button"
                  testID="company-wallet-retry"
                >
                  <Text style={[styles.actionText, { color: colors.gold }]}>{t('wallet.retry', { defaultValue: 'Tentar novamente' })}</Text>
                </TouchableOpacity>
              )}
              {isBlocked && (
                <TouchableOpacity
                  onPress={() => { void onSelect(null); }}
                  disabled={disabled}
                  accessibilityRole="button"
                  testID="company-wallet-use-personal"
                >
                  <Text style={[styles.actionText, { color: colors.navy }]}>{t('wallet.use_personal', { defaultValue: 'Usar minha carteira pessoal' })}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
      </View>

      <Modal visible={modalVisible} transparent animationType="fade">
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setModalVisible(false)}>
          <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + 20 }]}>
            <View style={styles.header}>
              <Text style={[styles.title, { color: colors.foreground }]}>{t('wallet.select_title', { defaultValue: 'Usar créditos de' })}</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Feather name="x" size={20} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <TouchableOpacity 
                style={[styles.option, selectedWalletId === null && { backgroundColor: colors.gold + '15' }]} 
                onPress={() => { void onSelect(null); setModalVisible(false); }}
                testID="company-wallet-select-personal"
              >
                <View style={[styles.iconBox, { backgroundColor: colors.secondary }]}>
                  <Feather name="user" size={18} color={colors.foreground} />
                </View>
                <View style={styles.optionContent}>
                  <Text style={[styles.optionTitle, { color: colors.foreground }]}>{t('wallet.personal', { defaultValue: 'Conta Pessoal' })}</Text>
                  <Text style={[styles.optionSub, { color: colors.mutedForeground }]}>
                    {options?.personal.credits_remaining ?? '—'} {t('wallet.credits_available', { defaultValue: 'créditos disponíveis' })}
                  </Text>
                </View>
                {selectedWalletId === null && <Feather name="check" size={20} color={colors.gold} />}
              </TouchableOpacity>

              {options && options.wallets.filter(w => w.can_spend).map(wallet => (
                <TouchableOpacity 
                  key={wallet.company_id}
                  style={[styles.option, selectedWalletId === wallet.company_id && { backgroundColor: colors.gold + '15' }]} 
                  onPress={() => { void onSelect(wallet.company_id); setModalVisible(false); }}
                >
                  <View style={[styles.iconBox, { backgroundColor: colors.secondary }]}>
                    <Feather name={wallet.kind === 'individual_guest' || wallet.kind === 'corporate' ? 'users' : 'briefcase'} size={18} color={colors.foreground} />
                  </View>
                  <View style={styles.optionContent}>
                    <Text style={[styles.optionTitle, { color: colors.foreground }]} numberOfLines={1}>{walletLabel(wallet)}</Text>
                    <Text style={[styles.optionSub, { color: colors.mutedForeground }]}>
                      {wallet.credits_remaining} {t('wallet.credits_available', { defaultValue: 'créditos disponíveis' })}
                    </Text>
                  </View>
                  {selectedWalletId === wallet.company_id && <Feather name="check" size={20} color={colors.gold} />}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  wrapper: {
    alignItems: 'flex-end',
    flexShrink: 1,
    maxWidth: '100%',
  },
  text: {
    fontSize: 12,
    fontWeight: '700',
    maxWidth: 100,
  },
  warning: {
    width: 260,
    maxWidth: '100%',
    marginTop: 6,
    padding: 10,
    borderWidth: 1,
    borderRadius: 10,
    gap: 8,
  },
  warningText: {
    fontSize: 12,
    lineHeight: 17,
  },
  warningActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 12,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '80%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    gap: 12,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionContent: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  optionSub: {
    fontSize: 12,
    marginTop: 2,
  },
});
