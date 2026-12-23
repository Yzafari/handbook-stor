import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppSettings } from '../core/settings/AppSettingsContext';
import { useLocalSearchParams } from 'expo-router';
import { apiErrorMessage } from '../core/network/errors';
import { initLogin, issueChallenge, signAndVerifyChallenge } from '../core/network/deviceAuth';
import { requireLocalAuth } from '../core/security/localAuth';

export default function PasswordlessLoginScreen() {
  const { t } = useAppSettings();
  const params = useLocalSearchParams();
  const [identifier, setIdentifier] = useState('');
  const [pendingLoginId, setPendingLoginId] = useState<string | null>(params.pendingLoginId ? String(params.pendingLoginId) : null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    setLoading(true); setError('');
    try {
      const res = await initLogin(identifier.trim());
      if (res?.requires_activation_code) {
        setStatus('requires_activation_code');
      } else if (res?.pending_login_id) {
        setPendingLoginId(String(res.pending_login_id));
        setStatus('pending');
      } else {
        setStatus(JSON.stringify(res));
      }
    } catch (e: any) {
      setError(apiErrorMessage(e, 'loginError'));
    } finally { setLoading(false); }
  };

  const verify = async () => {
    if (!pendingLoginId) return;
    setLoading(true); setError('');
    try {
      const ok = await requireLocalAuth();
      if (!ok) { setError('local_auth_failed'); return; }
      const issued = await issueChallenge('LOGIN', pendingLoginId);
      const verified = await signAndVerifyChallenge(String(issued.challenge_id || issued.challengeId), String(issued.challenge || issued.nonce), pendingLoginId);
      setStatus('verified: ' + (verified?.device_id ?? ''));
    } catch (e: any) {
      setError(apiErrorMessage(e, 'verification_failed'));
    } finally { setLoading(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Passwordless Login</Text>
        <TextInput style={styles.input} value={identifier} onChangeText={setIdentifier} placeholder="identifier" />
        <Pressable style={styles.btn} onPress={start} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Start</Text>}
        </Pressable>
        {!!pendingLoginId && <Text style={styles.info}>pending: {pendingLoginId}</Text>}
        {!!status && <Text style={styles.info}>{status}</Text>}
        {!!pendingLoginId && (
          <Pressable style={styles.btn} onPress={verify} disabled={loading}>
            <Text style={styles.btnText}>Verify challenge</Text>
          </Pressable>
        )}
        {!!error && <Text style={styles.err}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0B1220' },
  content: { padding: 24 },
  title: { color: '#fff', fontSize: 22, fontWeight: '700', marginBottom: 16 },
  input: { backgroundColor: '#1F2937', color: '#fff', padding: 12, borderRadius: 10, marginBottom: 12 },
  btn: { backgroundColor: '#2563EB', padding: 12, borderRadius: 10, alignItems: 'center', marginBottom: 12 },
  btnText: { color: '#fff', fontWeight: '700' },
  info: { color: '#9CA3AF', marginBottom: 8 },
  err: { color: '#F87171', marginTop: 8 },
});