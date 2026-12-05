import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { enc, post, sized } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/useLoad';
import { PostCard } from '@/ui/PostCard';
import { Avatar, Btn, C, Empty, Loading } from '@/ui/kit';

export default function StarClub() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { signedIn, session } = useAuth();
  const star = useLoad<any>(`/api/stars/${enc(id)}`);
  const club = useLoad<any>(`/api/fans/club/${enc(id)}`, [session?.token]);
  const [busy, setBusy] = useState(false);
  const s = star.data, c = club.data;

  const join = async () => {
    if (!signedIn) return router.push('/signin');
    setBusy(true);
    try { await post(`/api/fans/club/${enc(id)}/join`, { starName: s?.name, starImage: s?.image }); await club.reload(); }
    catch (e: any) { Alert.alert(e.message); } finally { setBusy(false); }
  };

  const header = (
    <View>
      <View style={{ height: 340 }}>
        {s?.image ? <Image source={{ uri: sized(s.imageOriginal || s.image, 400) }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" /> : null}
        <LinearGradient colors={['rgba(18,10,42,0.15)', 'rgba(18,10,42,0.95)']} style={StyleSheet.absoluteFill} />
        <View style={hs.heroText}>
          <Text style={hs.title}>{s?.name || ' '} Fan Club</Text>
          <Text style={hs.sub}>{s ? `${s.industryLabel} · ${s.role}` : ''}</Text>
        </View>
      </View>
      <View style={hs.ticket}>
        <View style={{ flex: 1 }}>
          <Text style={hs.big}>{c?.clubRank ? `#${c.clubRank}` : '—'}</Text>
          <Text style={hs.small}>Club rank{c?.clubCount ? ` of ${c.clubCount}` : ''}</Text>
        </View>
        <View style={hs.div} />
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Text style={hs.big}>{c?.members ?? '—'}</Text>
          <Text style={hs.small}>Members</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 14, marginBottom: 8 }}>
        {c?.joined ? <Btn kind="soft" title="Joined ✓" style={{ flex: 1 }} /> : <Btn title="Join club" busy={busy} onPress={join} style={{ flex: 1 }} />}
        <Btn kind="ghost" title="Post" icon={<Plus size={18} color={C.brand} />} onPress={() => router.push({ pathname: '/new', params: { star: id } })} />
      </View>
      {s?.bio ? <Text style={hs.bio} numberOfLines={4}>{s.bio}</Text> : null}
      {c?.topFans?.length ? (
        <View style={{ paddingHorizontal: 14, marginBottom: 10 }}>
          <Text style={hs.section}>Top fans</Text>
          <FlatList horizontal data={c.topFans.slice(0, 10)} keyExtractor={(f: any, i) => f.user?.id || String(i)} showsHorizontalScrollIndicator={false}
            renderItem={({ item, index }) => (
              <View style={{ alignItems: 'center', width: 70 }}>
                <Avatar src={item.user?.avatar} name={item.user?.name} size={48} />
                <Text numberOfLines={1} style={hs.fan}>#{index + 1} {item.user?.name}</Text>
              </View>
            )} />
        </View>
      ) : null}
      <Text style={[hs.section, { marginHorizontal: 14 }]}>Fan posts</Text>
      <Text style={hs.note}>Unofficial fan club · community-run and not affiliated with or endorsed by {s?.name || 'this celebrity'}.</Text>
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: C.bg }}
      data={c?.posts || []}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={header}
      ListEmptyComponent={club.loading ? <Loading /> : <Empty text="No posts yet. Be the first!" />}
      renderItem={({ item }) => <PostCard post={item} onDeleted={club.reload} />}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => { star.reload(); club.reload(); }} colors={[C.brand]} />}
      contentContainerStyle={{ paddingBottom: 30 }}
    />
  );
}

const hs = StyleSheet.create({
  heroText: { position: 'absolute', left: 18, right: 18, bottom: 40 },
  title: { color: '#fff', fontSize: 30, fontWeight: '900' },
  sub: { color: 'rgba(255,255,255,0.8)', fontWeight: '600', marginTop: 4 },
  ticket: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', marginHorizontal: 14, marginTop: -26, marginBottom: 14, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: C.line, elevation: 3 },
  div: { width: 1, height: 36, backgroundColor: C.line, marginHorizontal: 10 },
  big: { fontSize: 24, fontWeight: '900', color: C.brand },
  small: { color: C.sub, fontWeight: '600', fontSize: 12 },
  bio: { color: C.sub, paddingHorizontal: 16, marginVertical: 8, lineHeight: 20 },
  section: { fontSize: 17, fontWeight: '800', color: C.ink, marginBottom: 8 },
  fan: { fontSize: 11, color: C.ink, fontWeight: '600', marginTop: 4 },
  note: { color: C.sub, fontSize: 11.5, marginHorizontal: 14, marginBottom: 10 },
});
