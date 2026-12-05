import { Send } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, FlatList, StyleSheet, KeyboardAvoidingView, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ago } from '@/lib/api';
import { Avatar, C, Empty } from './kit';

export type Msg = { id: string; text: string; at: string; mine: boolean; name?: string; avatar?: string | null };

/** Message list + composer shared by group chat and direct messages. Long-press your own message to delete it. */
export function ChatView({ messages, onSend, onDelete, onReport, showNames }: {
  messages: Msg[]; onSend: (t: string) => Promise<void>; onDelete?: (m: Msg) => Promise<void>; onReport?: (m: Msg) => Promise<void>; showNames?: boolean;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try { await onSend(t); setText(''); } catch (e: any) { Alert.alert(e.message); } finally { setBusy(false); }
  };
  const press = (m: Msg) => {
    if (m.mine && onDelete) Alert.alert('Delete message?', undefined, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => onDelete(m).catch((e) => Alert.alert(e.message)) }]);
    else if (!m.mine && onReport) Alert.alert('Report message?', m.text.slice(0, 80), [{ text: 'Cancel' }, { text: 'Report', style: 'destructive', onPress: () => onReport(m).then(() => Alert.alert('Thanks', 'We’ll review it.')).catch((e) => Alert.alert(e.message)) }]);
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={90}>
        <FlatList
          inverted
          data={[...messages].reverse()}
          keyExtractor={(m) => m.id}
          ListEmptyComponent={<View style={{ transform: [{ scaleY: -1 }] }}><Empty text="Say hi 👋" /></View>}
          contentContainerStyle={{ padding: 12, gap: 8 }}
          renderItem={({ item: m }) => (
            <Pressable onLongPress={() => press(m)} style={{ flexDirection: 'row', gap: 8, justifyContent: m.mine ? 'flex-end' : 'flex-start', alignItems: 'flex-end' }}>
              {!m.mine && showNames ? <Avatar src={m.avatar} name={m.name} size={28} /> : null}
              <View style={{ maxWidth: '78%', backgroundColor: m.mine ? C.brand : '#fff', borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8, borderWidth: m.mine ? 0 : 1, borderColor: C.line }}>
                {!m.mine && showNames ? <Text style={{ fontWeight: '800', color: C.brand, fontSize: 12 }}>{m.name}</Text> : null}
                <Text style={{ color: m.mine ? '#fff' : C.ink, fontSize: 15, lineHeight: 20 }}>{m.text}</Text>
                <Text style={{ color: m.mine ? 'rgba(255,255,255,0.7)' : C.sub, fontSize: 10.5, marginTop: 2, alignSelf: 'flex-end' }}>{ago(m.at)}</Text>
              </View>
            </Pressable>
          )}
        />
        <View style={cs.bar}>
          <TextInput value={text} onChangeText={setText} placeholder="Message…" placeholderTextColor="#a69fbf" style={cs.input} maxLength={500} onSubmitEditing={send} />
          <Pressable onPress={send} style={[cs.send, busy && { opacity: 0.5 }]}><Send size={20} color="#fff" /></Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const cs = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 8, padding: 10, borderTopWidth: 1, borderColor: C.line, backgroundColor: '#fff' },
  input: { flex: 1, backgroundColor: C.soft, borderRadius: 99, paddingHorizontal: 16, paddingVertical: 10, fontSize: 15, color: C.ink },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
});
