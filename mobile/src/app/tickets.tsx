import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, TextInput, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../core/auth/AuthContext';
import { getApiBaseUrl } from '../core/network/api';
import { api } from '../core/network/api';

export default function TicketsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [tracking, setTracking] = useState('');
  const [result, setResult] = useState('');
  const [tickets, setTickets] = useState<any[]>([]);

  const load = async () => {
    try {
      const res = await api.get('/tickets/my');
      setTickets(res.data?.data ?? res.data ?? []);
    } catch (e) {}
  };

  useEffect(() => { load(); }, []);

  const submit = async () => {
    try {
      const res = await api.post('/tickets', { subject, message, category: 'Other' });
      const data = res.data?.data ?? res.data;
      setResult(data?.tracking_code || data?.trackingCode || '');
      setSubject(''); setMessage('');
      load();
    } catch (e: any) {
      setResult(e?.response?.data?.message || 'خطا');
    }
  };

  const track = async () => {
    try {
      const res = await api.get(`/tickets/${tracking}`);
      setResult(JSON.stringify(res.data?.data ?? res.data));
    } catch (e: any) {
      setResult(e?.response?.data?.message || 'یافت نشد');
    }
  };

  return (
    <ScrollView style={{ flex: 1, padding: 16 }}>
      <Text style={{ fontSize: 18, fontWeight: '800', marginBottom: 12 }}>تیکت به ادمین</Text>
      <TextInput placeholder="موضوع" value={subject} onChangeText={setSubject} style={styles.input} />
      <TextInput placeholder="پیام" value={message} onChangeText={setMessage} style={[styles.input, { height: 100 }]} multiline />
      <Pressable onPress={submit} style={styles.btn}><Text style={{ color: '#fff' }}>ارسال تیکت</Text></Pressable>
      {result ? <Text style={{ marginVertical: 8 }}>{result}</Text> : null}
      <TextInput placeholder="کد پیگیری" value={tracking} onChangeText={setTracking} style={styles.input} />
      <Pressable onPress={track} style={styles.btn}><Text style={{ color: '#fff' }}>پیگیری</Text></Pressable>
      {tickets.map((t: any) => (
        <View key={t.id} style={{ padding: 10, borderWidth: 1, borderColor: '#ddd', borderRadius: 8, marginTop: 8 }}>
          <Text style={{ fontWeight: '700' }}>{t.subject}</Text>
          <Text>{t.status}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, marginBottom: 8 },
  btn: { backgroundColor: '#1D6FE0', padding: 12, borderRadius: 8, alignItems: 'center', marginBottom: 8 },
});
