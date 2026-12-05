import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { ChevronRight, FileText, Gift, LogOut, Sparkles, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BASE, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/useLoad';
import { Avatar, Btn, C, Field, s } from '@/ui/kit';

export default function Profile() {
  const { signedIn, session, logout, refresh } = useAuth();
  const me = useLoad<any>(signedIn ? '/api/fans/me' : null, [session?.token]);
  const wallet = useLoad<any>(signedIn ? '/api/fans/stars' : null, [session?.token]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [delOpen, setDelOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!signedIn) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, padding: 24, justifyContent: 'center', gap: 14 }}>
        <Text style={{ fontSize: 30, fontWeight: '900', color: C.brand }}>StarLoop</Text>
        <Text style={{ fontSize: 17, color: C.ink }}>Join your favourite stars’ fan clubs, post, chat with fans and earn Stars.</Text>
        <Btn title="Sign in or create account" onPress={() => router.push('/signin')} />
        <Text style={{ color: C.brand, fontWeight: '700', textAlign: 'center' }} onPress={() => router.push('/legal')}>Terms & Privacy</Text>
      </SafeAreaView>
    );
  }
  const u = me.data || session?.user || {};

  const save = async () => {
    setBusy(true); setErr('');
    try { const nu = await post('/api/fans/me', { name, bio }); refresh(nu); me.reload(); setEditing(false); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const photo = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true, allowsEditing: true, aspect: [1, 1] });
    if (r.canceled || !r.assets[0]?.base64) return;
    try { const nu = await post('/api/fans/me', { avatar: `data:image/jpeg;base64,${r.assets[0].base64}` }); refresh(nu); me.reload(); } catch (e: any) { Alert.alert(e.message); }
  };
  const invite = async () => {
    await Share.share({ message: `Join me on StarLoop — fan clubs for your favourite stars! ${BASE}/?ref=${u.id}` });
  };
  const del = async () => {
    setBusy(true); setErr('');
    try { await post('/api/fans/me/delete', { password: pw }); await logout(); Alert.alert('Account deleted', 'Your account and data have been erased.'); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Pressable onPress={photo}><Avatar src={u.avatar} name={u.name} size={96} ring /></Pressable>
          <Text style={{ fontSize: 22, fontWeight: '900', color: C.ink }}>{u.name}</Text>
          {u.bio ? <Text style={{ color: C.sub, textAlign: 'center' }}>{u.bio}</Text> : null}
          <Text style={{ color: C.brand, fontWeight: '700' }} onPress={() => { setName(u.name || ''); setBio(u.bio || ''); setEditing(!editing); }}>{editing ? 'Cancel' : 'Edit profile'}</Text>
        </View>
        {editing ? (
          <View style={{ gap: 10 }}>
            <Field label="Name" value={name} onChangeText={setName} maxLength={30} />
            <Field label="Bio" value={bio} onChangeText={setBio} maxLength={160} multiline />
            {err ? <Text style={s.error}>{err}</Text> : null}
            <Btn title="Save" busy={busy} onPress={save} />
          </View>
        ) : null}

        <Pressable onPress={() => router.push('/wallet')} style={p.stars}>
          <Sparkles color="#fff" size={26} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900' }}>{wallet.data?.balance ?? '—'} Stars</Text>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontWeight: '600' }}>Check in daily · redeem for UPI cash</Text>
          </View>
          <ChevronRight color="#fff" />
        </Pressable>

        <View style={p.list}>
          <Row icon={<Gift color={C.brand} size={20} />} label="Invite friends · earn up to 300 Stars" onPress={invite} />
          <Row icon={<FileText color={C.brand} size={20} />} label="Terms & Privacy" onPress={() => router.push('/legal')} />
          <Row icon={<LogOut color={C.brand} size={20} />} label="Sign out" onPress={() => Alert.alert('Sign out?', undefined, [{ text: 'Cancel' }, { text: 'Sign out', onPress: logout }])} />
          <Row icon={<Trash2 color={C.red} size={20} />} label="Delete my account" danger onPress={() => setDelOpen(!delOpen)} />
        </View>
        {delOpen ? (
          <View style={{ gap: 10, backgroundColor: '#fff', padding: 14, borderRadius: 18, borderWidth: 1, borderColor: C.red }}>
            <Text style={{ color: C.ink }}>This permanently erases your account, posts, comments, messages and Stars. Pending payouts are cancelled. This can’t be undone.</Text>
            {me.data?.hasPassword !== false ? <Field label="Confirm your password" value={pw} onChangeText={setPw} secureTextEntry /> : null}
            {err ? <Text style={s.error}>{err}</Text> : null}
            <Btn kind="danger" title="Delete forever" busy={busy} onPress={() => Alert.alert('Delete your account?', 'This cannot be undone.', [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: del }])} />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ icon, label, onPress, danger }: any) {
  return (
    <Pressable onPress={onPress} style={p.row}>
      {icon}<Text style={{ flex: 1, fontWeight: '700', color: danger ? C.red : C.ink, fontSize: 15 }}>{label}</Text><ChevronRight color={C.sub} size={18} />
    </Pressable>
  );
}

const p = StyleSheet.create({
  stars: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.brand, borderRadius: 22, padding: 18 },
  list: { backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderBottomWidth: 1, borderColor: C.line },
});
