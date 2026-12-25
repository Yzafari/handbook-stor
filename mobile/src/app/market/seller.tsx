import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppScreen } from '../../features/common/AppScreen';
import { MARKET_TEXTS } from '../../features/market/texts';
import { SELLER_TEXTS } from '../../features/market/sellerTexts';
import {
  getMyStoreApplications,
  isStoreApplicationBlocking,
  type StoreApplication,
} from '../../core/network/market';
import { useAuth } from '../../core/auth/AuthContext';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';

export default function SellerScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const [applications, setApplications] = useState<StoreApplication[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (!user) return undefined;

      let cancelled = false;
      setLoading(true);
      setError('');

      getMyStoreApplications()
        .then((result) => {
          if (!cancelled) setApplications(result);
        })
        .catch(() => {
          if (!cancelled) setError(MARKET_TEXTS.loadError);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });

      return () => {
        cancelled = true;
      };
    }, [user?.id])
  );

  const retry = () => {
    setError('');
    setLoading(true);

    getMyStoreApplications()
      .then(setApplications)
      .catch(() => setError(MARKET_TEXTS.loadError))
      .finally(() => setLoading(false));
  };

  if (!user) {
    return (
      <AppScreen title={SELLER_TEXTS.hubTitle}>
        <View style={styles.centered}>
          <Text style={[styles.message, { color: ui.muted, textAlign }]}>
            {SELLER_TEXTS.loginRequired}
          </Text>
          <Pressable
            onPress={() => router.push('/login')}
            style={[styles.button, { backgroundColor: ui.accent }]}
          >
            <Text style={styles.buttonText}>{SELLER_TEXTS.login}</Text>
          </Pressable>
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen title={SELLER_TEXTS.hubTitle}>
      {loading ? (
        <ActivityIndicator color={ui.accent} size="large" style={styles.loader} />
      ) : error ? (
        <View style={styles.centered}>
          <Text style={[styles.message, { color: ui.danger, textAlign }]}>{error}</Text>
          <Pressable
            onPress={retry}
            style={[styles.button, { backgroundColor: ui.accent }]}
          >
            <Text style={styles.buttonText}>{MARKET_TEXTS.retry}</Text>
          </Pressable>
        </View>
      ) : applications.length === 0 ? (
        <View style={styles.centered}>
          <Text style={[styles.message, { color: ui.muted, textAlign }]}>
            {SELLER_TEXTS.noApplications}
          </Text>
          <Pressable
            onPress={() => router.push('/market/seller-apply')}
            style={[styles.button, { backgroundColor: ui.accent }]}
          >
            <Text style={styles.buttonText}>{SELLER_TEXTS.applyButton}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {applications.map((application) => {
            const canEdit =
              application.status === 'PENDING' ||
              (application.status === 'UNDER_REVIEW' && application.needsCorrection);

            return (
              <View
                key={application.id}
                style={[
                  styles.card,
                  { backgroundColor: ui.surface, borderColor: ui.border },
                ]}
              >
                <View style={[styles.cardHeader, { flexDirection: rowDirection }]}>
                  <Text style={[styles.name, { color: ui.text, textAlign }]}>
                    {application.name}
                  </Text>
                  <Text style={[styles.status, { color: ui.accent }]}>
                    {SELLER_TEXTS.statusLabels[application.status]}
                  </Text>
                </View>

                <Text style={[styles.code, { color: ui.muted, textAlign }]}>
                  {SELLER_TEXTS.fields.name}: {application.code}
                </Text>

                {application.status === 'UNDER_REVIEW' && application.needsCorrection && (
                  <Text style={[styles.notice, { color: ui.volt, textAlign }]}>
                    {SELLER_TEXTS.needsCorrectionLabel}
                  </Text>
                )}

                {!!(application.rejectionReason || application.reviewNote) && (
                  <View style={[styles.note, { backgroundColor: ui.surfaceAlt }]}>
                    <Text style={[styles.noteLabel, { color: ui.text, textAlign }]}>
                      {application.status === 'REJECTED' ? 'دلیل رد درخواست' : SELLER_TEXTS.reviewNoteLabel}
                    </Text>
                    <Text style={[styles.noteText, { color: ui.muted, textAlign }]}>
                      {application.rejectionReason || application.reviewNote}
                    </Text>
                  </View>
                )}

                {application.status === 'REJECTED' && (
                  <Pressable
                    onPress={() => router.push('/tickets')}
                    style={[styles.button, { backgroundColor: ui.surfaceAlt, borderWidth: 1, borderColor: ui.border }]}
                  >
                    <Text style={[styles.buttonText, { color: ui.text }]}>مشاهده تیکت رد درخواست</Text>
                  </Pressable>
                )}

                {application.status === 'APPROVED' && (
                  <Text style={[styles.hint, { color: ui.accent, textAlign }]}>
                    {SELLER_TEXTS.approvedHint}
                  </Text>
                )}

                {canEdit && (
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/market/seller-apply',
                        params: { id: application.id },
                      })
                    }
                    style={[styles.button, { backgroundColor: ui.accent }]}
                  >
                    <Text style={styles.buttonText}>{SELLER_TEXTS.editButton}</Text>
                  </Pressable>
                )}
              </View>
            );
          })}

          {!isStoreApplicationBlocking(applications) && (
            <Pressable
              onPress={() => router.push('/market/seller-apply')}
              style={[styles.button, styles.applyButton, { backgroundColor: ui.accent }]}
            >
              <Text style={styles.buttonText}>{SELLER_TEXTS.applyButton}</Text>
            </Pressable>
          )}
        </>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
  },
  loader: {
    marginTop: 36,
  },
  message: {
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 14,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 15,
    marginBottom: 12,
  },
  cardHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  name: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
  },
  status: {
    fontSize: 12,
    fontWeight: '800',
  },
  code: {
    fontSize: 12,
    marginTop: 8,
  },
  notice: {
    fontSize: 12,
    fontWeight: '800',
    marginTop: 10,
  },
  note: {
    borderRadius: 10,
    padding: 11,
    marginTop: 12,
  },
  noteLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  noteText: {
    fontSize: 12,
    lineHeight: 19,
    marginTop: 4,
  },
  hint: {
    fontSize: 12,
    lineHeight: 20,
    marginTop: 12,
  },
  button: {
    alignSelf: 'flex-start',
    alignItems: 'center',
    borderRadius: 11,
    paddingHorizontal: 16,
    paddingVertical: 11,
    marginTop: 14,
  },
  applyButton: {
    alignSelf: 'stretch',
    marginBottom: 12,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
