import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ago } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/useLoad';
import { Avatar, Btn, C, Empty, H, Loading } from '@/ui/kit';

export default function Messages() {
  const { signedIn, session } = useAuth();
  const d = useLoad<any>(signedIn ? '/api/fans/dm' : null, [session?.token]);
  useFocusEffect(useCallback(() => { if (signedIn) d.reload(); }, [signedIn]));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <H style={{ margin: 16 }}>Messages</H>
      {!signedIn ? (
        <View style={{ padding: 24, gap: 12 }}><Empty text="Sign in to message other fans." /><Btn title="Sign in" onPress={() => router.push('/signin')} /></View>
      ) : (
        <FlatList
          data={d.data?.conversations || []}
          keyExtractor={(c: any) => c.user.id}
          ListEmptyComponent={d.loading ? <Loading /> : <Empty text="No messages yet. Tap a fan’s name on a post to say hi." />}
          refreshControl={<RefreshControl refreshing={false} onRefresh={d.reload} colors={[C.brand]} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push({ pathname: '/dm/[id]', params: { id: item.user.id, name: item.user.name } })} style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center' }}>
              <Avatar src={item.user.avatar} name={item.user.name} size={50} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>{item.user.name}</Text>
                <Text numberOfLines={1} style={{ color: item.unread ? C.ink : C.sub, fontWeight: item.unread ? '700' : '400' }}>{item.last.mine ? 'You: ' : ''}{item.last.text}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text style={{ color: C.sub, fontSize: 12 }}>{ago(item.last.at)}</Text>
                {item.unread ? <View style={{ backgroundColor: C.brand2, borderRadius: 99, minWidth: 20, paddingHorizontal: 6 }}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 12, textAlign: 'center' }}>{item.unread}</Text></View> : null}
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}
