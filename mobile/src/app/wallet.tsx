import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { ago, post } from '@/lib/api';
import { useLoad } from '@/lib/useLoad';
import { Btn, C, Card, Field, Loading, s } from '@/ui/kit';

export default function Wallet() {
  const w = useLoad<any>('/api/fans/stars');
  const [upi, setUpi] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  if (!w.data) return w.loading ? <Loading /> : <Text style={{ padding: 20, color: C.red }}>{w.error}</Text>;
  const d = w.data, o = d.offer || {};

  const checkin = async () => {
    setBusy('in');
    try { w.setData(await post('/api/fans/stars/checkin')); } catch (e: any) { Alert.alert(e.message); } finally { setBusy(''); }
  };
  const redeem = async () => {
    setErr('');
    if (!/^[\w.-]{2,}@[a-z]{2,}$/i.test(upi.trim())) return setErr('Enter a valid UPI ID, like name@okaxis');
    setBusy('r');
    try { await post('/api/fans/stars/redeem', { upi: upi.trim() }); Alert.alert('Requested', `₹${o.rupees} will be sent to ${upi.trim()} after review.`); setUpi(''); w.reload(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  };

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={false} onRefresh={w.reload} colors={[C.brand]} />}>
      <Card style={{ alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: 44, fontWeight: '900', color: C.brand }}>{d.balance}</Text>
        <Text style={{ color: C.sub, fontWeight: '700' }}>Stars · {d.streak || 0}-day streak</Text>
        <Btn title={d.checkedInToday ? 'Checked in today ✓' : 'Daily check-in'} disabled={d.checkedInToday} busy={busy === 'in'} onPress={checkin} style={{ marginTop: 8, alignSelf: 'stretch' }} />
      </Card>
      {o.open ? (
        <Card style={{ gap: 10 }}>
          <Text style={{ fontWeight: '800', fontSize: 17, color: C.ink }}>Redeem {o.stars} Stars → ₹{o.rupees} UPI</Text>
          <Text style={{ color: C.sub }}>Up to {o.perFanMonth}× a month · offer ends {o.until} · one UPI ID per account.</Text>
          <Field value={upi} onChangeText={setUpi} placeholder="yourname@upi" autoCapitalize="none" />
          {err ? <Text style={s.error}>{err}</Text> : null}
          <Btn title="Redeem" busy={busy === 'r'} disabled={d.balance < o.stars} onPress={redeem} />
        </Card>
      ) : null}
      {d.redeems?.length ? (
        <Card style={{ gap: 6 }}>
          <Text style={{ fontWeight: '800', color: C.ink }}>Payouts</Text>
          {d.redeems.map((r: any) => <Text key={r.id} style={{ color: C.sub }}>₹{r.rupees} → {r.upi} · {r.status}</Text>)}
        </Card>
      ) : null}
      <Card style={{ gap: 8 }}>
        <Text style={{ fontWeight: '800', color: C.ink }}>History</Text>
        {(d.ledger || []).map((e: any, i: number) => (
          <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: C.ink, flex: 1 }}>{e.label} <Text style={{ color: C.sub }}>· {ago(e.at)}</Text></Text>
            <Text style={{ fontWeight: '800', color: e.amount < 0 ? C.red : C.brand }}>{e.amount > 0 ? "+" : ""}{e.amount}</Text>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}
