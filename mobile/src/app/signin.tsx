import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, Text, View } from 'react-native';
import { post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Btn, C, Field, s } from '@/ui/kit';

export default function SignIn() {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const opened = useRef(Date.now());

  const go = async () => {
    setErr(''); setNote('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Enter a valid email');
    if (mode === 'forgot') {
      setBusy(true);
      try { await post('/api/fans/auth/forgot', { email: email.trim() }); setNote('If that email has an account, a reset link is on its way.'); }
      catch (e: any) { setErr(e.message); } finally { setBusy(false); }
      return;
    }
    if (pass.length < 6) return setErr('Password must be at least 6 characters');
    if (mode === 'up' && name.trim().length < 2) return setErr('Enter your name');
    if (mode === 'up' && !adult) return setErr('You must be 18 or older to join');
    setBusy(true);
    try {
      if (mode === 'up') await signup(email.trim(), pass, name.trim(), Date.now() - opened.current);
      else await login(email.trim(), pass);
      router.back();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding">
      <ScrollView contentContainerStyle={{ padding: 22, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 30, fontWeight: '900', color: C.brand }}>StarLoop</Text>
        <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{mode === 'up' ? 'Create your account' : mode === 'forgot' ? 'Reset password' : 'Welcome back'}</Text>
        {mode === 'up' ? <Field label="Name" value={name} onChangeText={setName} maxLength={30} autoComplete="name" /> : null}
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        {mode !== 'forgot' ? <Field label="Password" value={pass} onChangeText={setPass} secureTextEntry autoComplete={mode === 'up' ? 'new-password' : 'current-password'} /> : null}
        {mode === 'up' ? (
          <Pressable onPress={() => setAdult(!adult)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: C.brand, backgroundColor: adult ? C.brand : '#fff', alignItems: 'center', justifyContent: 'center' }}>{adult ? <Check size={16} color="#fff" /> : null}</View>
            <Text style={{ flex: 1, color: C.ink }}>I’m 18 or older and agree to the <Text style={{ color: C.brand, fontWeight: '700' }} onPress={() => router.push('/legal')}>Terms & Privacy Policy</Text></Text>
          </Pressable>
        ) : null}
        {err ? <Text style={s.error}>{err}</Text> : null}
        {note ? <Text style={{ color: C.brand, fontWeight: '600' }}>{note}</Text> : null}
        <Btn title={mode === 'up' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Sign in'} busy={busy} onPress={go} />
        {mode === 'in' ? <Text style={{ color: C.brand, fontWeight: '700', textAlign: 'center' }} onPress={() => setMode('forgot')}>Forgot password?</Text> : null}
        <Text style={{ textAlign: 'center', color: C.sub, marginTop: 8 }}>
          {mode === 'up' ? 'Already have an account? ' : 'New to StarLoop? '}
          <Text style={{ color: C.brand, fontWeight: '800' }} onPress={() => { setErr(''); setMode(mode === 'up' ? 'in' : 'up'); }}>{mode === 'up' ? 'Sign in' : 'Create account'}</Text>
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
