import { router, useLocalSearchParams } from 'expo-router';
import { Send, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ago, post as send } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/useLoad';
import { PostCard } from '@/ui/PostCard';
import { Avatar, C, Empty, Loading } from '@/ui/kit';

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { signedIn, session } = useAuth();
  const p = useLoad<any>(`/api/fans/posts/${id}`, [session?.token]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const comment = async () => {
    if (!signedIn) return router.push('/signin');
    if (!text.trim()) return;
    setBusy(true);
    try { const np = await send(`/api/fans/posts/${id}/comments`, { text }); setText(''); p.setData(np.id ? np : p.data); p.reload(); }
    catch (e: any) { Alert.alert(e.message); } finally { setBusy(false); }
  };
  const del = (cid: string) => Alert.alert('Delete comment?', undefined, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { try { await send(`/api/fans/posts/${id}/comments/${cid}/delete`); p.reload(); } catch (e: any) { Alert.alert(e.message); } } }]);

  if (!p.data) return p.loading ? <Loading /> : <Empty text={p.error || 'Post not found'} />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={90}>
        <FlatList
          data={p.data.comments || []}
          keyExtractor={(c: any) => c.id}
          ListHeaderComponent={<View style={{ paddingTop: 10 }}><PostCard key={p.data.id + p.data.likes} post={p.data} full onDeleted={() => router.back()} /><Text style={cs.h}>Comments</Text></View>}
          ListEmptyComponent={<Empty text="No comments yet" />}
          renderItem={({ item }) => (
            <View style={cs.row}>
              <Avatar src={item.user?.avatar} name={item.user?.name} size={34} />
              <View style={{ flex: 1 }}>
                <Text style={cs.name}>{item.user?.name} <Text style={cs.at}>· {ago(item.at)}</Text></Text>
                <Text style={cs.text}>{item.text}</Text>
              </View>
              {item.canDelete ? <Pressable hitSlop={10} onPress={() => del(item.id)}><Trash2 size={16} color={C.sub} /></Pressable> : null}
            </View>
          )}
        />
        <View style={cs.bar}>
          <TextInput value={text} onChangeText={setText} placeholder="Add a comment…" placeholderTextColor="#a69fbf" style={cs.input} maxLength={500} />
          <Pressable onPress={comment} disabled={busy} style={cs.send}><Send size={20} color="#fff" /></Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const cs = StyleSheet.create({
  h: { fontWeight: '800', fontSize: 16, color: C.ink, marginHorizontal: 16, marginVertical: 6 },
  row: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'flex-start' },
  name: { fontWeight: '800', color: C.ink },
  at: { fontWeight: '400', color: C.sub, fontSize: 12 },
  text: { color: C.ink, marginTop: 2, lineHeight: 20 },
  bar: { flexDirection: 'row', gap: 8, padding: 10, borderTopWidth: 1, borderColor: C.line, backgroundColor: '#fff' },
  input: { flex: 1, backgroundColor: C.soft, borderRadius: 99, paddingHorizontal: 16, paddingVertical: 10, fontSize: 15, color: C.ink },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
});
