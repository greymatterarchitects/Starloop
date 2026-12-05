import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { ago, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/useLoad';
import { Avatar, Btn, C, Empty, Loading } from '@/ui/kit';

export default function Alerts() {
  const { signedIn } = useAuth();
  const n = useLoad<any>(signedIn ? '/api/fans/notifications' : null);
  useEffect(() => { if (signedIn) post('/api/fans/notifications/read').catch(() => {}); }, [signedIn]);
  if (!signedIn) return <View style={{ padding: 24, gap: 12 }}><Empty text="Sign in to see likes, comments and star news." /><Btn title="Sign in" onPress={() => router.push('/signin')} /></View>;
  const open = (x: any) => {
    if (x.external && x.link) return WebBrowser.openBrowserAsync(x.link);
    const m = /^\/post\/([\w-]+)/.exec(x.link || '') || /^\/star\/([^/?#]+)/.exec(x.link || '');
    if (m && x.link.startsWith('/post/')) router.push(`/post/${m[1]}`);
    else if (m) router.push(`/star/${m[1]}`);
  };
  return (
    <FlatList
      style={{ backgroundColor: C.bg }}
      data={n.data?.items || []}
      keyExtractor={(x: any, i) => x.id || String(i)}
      ListEmptyComponent={n.loading ? <Loading /> : <Empty text="No alerts yet" />}
      refreshControl={<RefreshControl refreshing={false} onRefresh={n.reload} colors={[C.brand]} />}
      renderItem={({ item }) => (
        <Pressable onPress={() => open(item)} style={{ flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center', backgroundColor: item.read ? 'transparent' : C.soft, borderBottomWidth: 1, borderColor: C.line }}>
          <Avatar src={item.actor?.avatar || item.image} name={item.actor?.name || item.star?.name} size={42} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.ink, lineHeight: 20 }} numberOfLines={3}>{item.text}</Text>
            <Text style={{ color: C.sub, fontSize: 12, marginTop: 2 }}>{ago(item.at)}</Text>
          </View>
        </Pressable>
      )}
    />
  );
}
