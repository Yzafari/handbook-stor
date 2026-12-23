import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { redeemRecoveryCode } from '../core/network/deviceAuth';

export default function RecoveryScreen() {
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const redeem = async () => {
    setLoading(true); setError('');
    try {
      const res = await redeemRecoveryCode(identifier.trim(), code.trim());
      setStatus('redeemed: ' + (res?.device_id ?? ''));
    } catch (e: any) {
      setError(String(e?.message ?? 'recovery_failed'));
    } finally { setLoading(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Recovery</Text>
        <TextInput style={styles.input} value={identifier} onChangeText={setIdentifier} placeholder="identifier" />
        <TextInput style={styles.input} value={code} onChangeText={setCode} placeholder="recovery code" />
        <Pressable style={styles.btn} onPress={redeem} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Redeem</Text>}
        </Pressable>
        {!!status && <Text style={styles.info}>{status}</Text>}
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