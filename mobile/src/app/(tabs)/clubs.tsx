import { router } from 'expo-router';
import { MessagesSquare } from 'lucide-react-native';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ago } from '@/lib/api';
import { useLoad } from '@/lib/useLoad';
import { C, H, Loading } from '@/ui/kit';

export default function ChatRooms() {
  const r = useLoad<any[]>('/api/chat/rooms');
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <H style={{ margin: 16 }}>Fan chat rooms</H>
      <FlatList
        data={r.data || []}
        keyExtractor={(x) => x.id}
        ListEmptyComponent={r.loading ? <Loading /> : undefined}
        refreshControl={<RefreshControl refreshing={false} onRefresh={r.reload} colors={[C.brand]} />}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push({ pathname: '/chat/[room]', params: { room: item.id, label: item.label } })}
            style={{ flexDirection: 'row', gap: 14, alignItems: 'center', backgroundColor: '#fff', marginHorizontal: 14, marginBottom: 10, padding: 14, borderRadius: 20, borderWidth: 1, borderColor: C.line }}>
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' }}><MessagesSquare color={C.brand} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: 16 }}>{item.label}</Text>
              <Text numberOfLines={1} style={{ color: C.sub }}>{item.last ? `${item.last.name}: ${item.last.text}` : 'No messages yet'}</Text>
            </View>
            {item.last ? <Text style={{ color: C.sub, fontSize: 12 }}>{ago(item.last.at)}</Text> : null}
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
