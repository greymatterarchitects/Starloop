import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { PRIVACY, TERMS, UPDATED } from '@/lib/legal';
import { C } from '@/ui/kit';

export default function Legal() {
  const [tab, setTab] = useState<'t' | 'p'>('t');
  const items = (tab === 't' ? TERMS : PRIVACY) as string[][];
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 18, gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['t', 'Terms of use'], ['p', 'Privacy policy']] as const).map(([k, l]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: 99, backgroundColor: tab === k ? C.brand : '#fff', borderWidth: 1, borderColor: tab === k ? C.brand : C.line }}>
            <Text style={{ fontWeight: '700', color: tab === k ? '#fff' : C.ink }}>{l}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={{ color: C.sub }}>Last updated {UPDATED}</Text>
      {items.map(([h, p]) => (
        <View key={h} style={{ gap: 4 }}>
          <Text style={{ fontWeight: '800', fontSize: 16, color: C.ink }}>{h}</Text>
          <Text style={{ color: C.ink, lineHeight: 21 }}>{p}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
