import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { sized } from '@/lib/api';

export const C = {
  brand: '#7c5cff',
  brand2: '#ff4fa3',
  bg: '#fbf8fd',
  card: '#ffffff',
  ink: '#120a2a',
  sub: '#6b6385',
  line: '#ece6f5',
  soft: '#f3eefc',
  red: '#e5484d',
  gold: '#f5b301',
};
export const GRAD = [C.brand, C.brand2] as const;

export function Avatar({ src, name, size = 40, ring }: { src?: string | null; name?: string; size?: number; ring?: boolean }) {
  const inner = src ? (
    <Image source={{ uri: sized(src, size) }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.soft }} contentFit="cover" transition={150} />
  ) : (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: C.brand, fontWeight: '800', fontSize: size * 0.4 }}>{(name || '?').trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
  if (!ring) return inner;
  return (
    <LinearGradient colors={GRAD} style={{ padding: 2.5, borderRadius: size }}>
      <View style={{ padding: 2, borderRadius: size, backgroundColor: '#fff' }}>{inner}</View>
    </LinearGradient>
  );
}

export function Btn({ title, onPress, kind = 'primary', busy, disabled, icon, style, small }: {
  title: string; onPress?: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'soft'; busy?: boolean; disabled?: boolean; icon?: ReactNode; style?: ViewStyle; small?: boolean;
}) {
  const off = disabled || busy;
  const body = (
    <View style={[s.btnIn, small && { paddingVertical: 8, paddingHorizontal: 14 }]}>
      {busy ? <ActivityIndicator color={kind === 'primary' ? '#fff' : C.brand} /> : icon}
      <Text style={[s.btnText, small && { fontSize: 14 }, { color: kind === 'primary' ? '#fff' : kind === 'danger' ? C.red : C.brand }]}>{title}</Text>
    </View>
  );
  return (
    <Pressable onPress={off ? undefined : onPress} style={({ pressed }) => [{ opacity: off ? 0.5 : pressed ? 0.85 : 1, borderRadius: 999, overflow: 'hidden' }, style]}>
      {kind === 'primary' ? <LinearGradient colors={GRAD} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>{body}</LinearGradient>
        : <View style={{ backgroundColor: kind === 'soft' ? C.soft : 'transparent', borderWidth: kind === 'soft' ? 0 : 1.5, borderColor: kind === 'danger' ? C.red : C.brand, borderRadius: 999 }}>{body}</View>}
    </Pressable>
  );
}

export function Field(p: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {p.label ? <Text style={s.label}>{p.label}</Text> : null}
      <TextInput placeholderTextColor="#a69fbf" {...p} style={[s.input, p.multiline && { minHeight: 110, textAlignVertical: 'top' }, p.style]} />
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Empty({ text }: { text: string }) {
  return <Text style={{ color: C.sub, textAlign: 'center', padding: 32 }}>{text}</Text>;
}

export function Loading() {
  return <View style={{ padding: 40 }}><ActivityIndicator color={C.brand} size="large" /></View>;
}

export function H({ children, style }: { children: ReactNode; style?: any }) {
  return <Text style={[{ fontSize: 20, fontWeight: '800', color: C.ink }, style]}>{children}</Text>;
}

export const s = StyleSheet.create({
  btnIn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, paddingHorizontal: 20 },
  btnText: { fontWeight: '800', fontSize: 16 },
  label: { fontWeight: '700', color: C.ink, fontSize: 14 },
  input: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: C.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.ink },
  card: { backgroundColor: C.card, borderRadius: 22, padding: 16, borderWidth: 1, borderColor: C.line },
  error: { color: C.red, fontWeight: '600' },
});
