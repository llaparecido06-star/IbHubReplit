import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, ScrollView, Platform } from 'react-native';
import { Feather } from '@/components/ui/Icon';
import { useColors } from '@/hooks/useColors';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WalletOptionsResponse, WalletOption } from '@/hooks/useCompanyWallet';

interface Props {
  options: WalletOptionsResponse | null;
  selectedWalletId: string | null;
  onSelect: (walletId: string | null) => void;
  disabled?: boolean;
  error?: string | null;
}

export function CompanyWalletSelector({ options, selectedWalletId, onSelect, disabled, error }: Props) {
  const colors = useColors();
  const { t } = useTranslation();
  const [modalVisible, setModalVisible] = useState(false);
  const insets = useSafeAreaInsets();

  if (!error && (!options || options.wallets.length === 0)) {
    return null; // Don't show selector if user has no companies that can share credits
  }

  const hasSpendableWallets = options?.wallets.some(w => w.can_spend) ?? false;
  if (!error && !hasSpendableWallets) return null;

  const activeName = selectedWalletId ? options?.wallets.find(w => w.company_id === selectedWalletId)?.company_name ?? 'Erro na Carteira' : t('wallet.personal', { defaultValue: 'Conta Pessoal' });

  return (
    <>
      <TouchableOpacity 
        style={[styles.container, { backgroundColor: error ? '#fef2f2' : colors.gold + '15', borderColor: error ? '#fecaca' : colors.gold + '40', opacity: disabled ? 0.6 : 1 }]}
        onPress={() => !disabled && setModalVisible(true)}
        disabled={disabled}
      >
        <Feather name={error ? "alert-circle" : (selectedWalletId ? "briefcase" : "user")} size={14} color={error ? '#dc2626' : colors.gold} />
        <Text style={[styles.text, { color: error ? '#dc2626' : colors.gold }]} numberOfLines={1}>{activeName}</Text>
        <Feather name="chevron-down" size={14} color={error ? '#dc2626' : colors.gold} />
      </TouchableOpacity>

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
                onPress={() => { onSelect(null); setModalVisible(false); }}
              >
                <View style={[styles.iconBox, { backgroundColor: colors.secondary }]}>
                  <Feather name="user" size={18} color={colors.foreground} />
                </View>
                <View style={styles.optionContent}>
                  <Text style={[styles.optionTitle, { color: colors.foreground }]}>{t('wallet.personal', { defaultValue: 'Conta Pessoal' })}</Text>
                  <Text style={[styles.optionSub, { color: colors.mutedForeground }]}>
                    {options?.personal.credits_remaining ?? 0} {t('wallet.credits_available', { defaultValue: 'créditos disponíveis' })}
                  </Text>
                </View>
                {selectedWalletId === null && <Feather name="check" size={20} color={colors.gold} />}
              </TouchableOpacity>

              {options && options.wallets.filter(w => w.can_spend).map(wallet => (
                <TouchableOpacity 
                  key={wallet.company_id}
                  style={[styles.option, selectedWalletId === wallet.company_id && { backgroundColor: colors.gold + '15' }]} 
                  onPress={() => { onSelect(wallet.company_id); setModalVisible(false); }}
                >
                  <View style={[styles.iconBox, { backgroundColor: colors.secondary }]}>
                    <Feather name="briefcase" size={18} color={colors.foreground} />
                  </View>
                  <View style={styles.optionContent}>
                    <Text style={[styles.optionTitle, { color: colors.foreground }]} numberOfLines={1}>{wallet.company_name}</Text>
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
  text: {
    fontSize: 12,
    fontWeight: '700',
    maxWidth: 100,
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
