import { router } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { enc } from '@/lib/api';
import { useLoad } from '@/lib/useLoad';
import { NewsCard, PostCard } from '@/ui/PostCard';
import { Avatar, C, Empty, Loading } from '@/ui/kit';

const INDUSTRIES = [
  ['tollywood', 'Tollywood'], ['kollywood', 'Kollywood'], ['bollywood', 'Bollywood'],
  ['mollywood', 'Mollywood'], ['sandalwood', 'Sandalwood'], ['hollywood', 'Hollywood'],
];

export default function Home() {
  const [ind, setInd] = useState('tollywood');
  const stars = useLoad<any>(`/api/fanbase?industry=${ind}&limit=16`);
  const feed = useLoad<any>(`/api/fans/feed?industry=${ind}`);
  const refresh = () => { stars.reload(); feed.reload(); };

  const header = (
    <View>
      <View style={h.top}>
        <View>
          <Text style={h.logo}>StarLoop</Text>
          <Text style={h.tag}>YOUR CELEBRITY CLUBS</Text>
        </View>
        <Pressable onPress={() => router.push('/alerts')} hitSlop={10} style={h.bell}><Bell color={C.ink} size={22} /></Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={h.tabs}>
        {INDUSTRIES.map(([id, label]) => (
          <Pressable key={id} onPress={() => setInd(id)} style={[h.chip, ind === id && h.chipOn]}>
            <Text style={[h.chipT, ind === id && { color: '#fff' }]}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 14, paddingVertical: 8 }}>
        {(stars.data?.stars || []).map((s: any) => (
          <Pressable key={s.id} onPress={() => router.push(`/star/${enc(s.id)}`)} style={{ alignItems: 'center', width: 76 }}>
            <Avatar src={s.image} name={s.name} size={64} ring />
            <Text numberOfLines={1} style={h.starName}>{s.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Text style={h.section}>For you</Text>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <FlatList
        data={feed.data?.items || []}
        keyExtractor={(x) => x.key}
        ListHeaderComponent={header}
        ListEmptyComponent={feed.loading ? <Loading /> : <Empty text={feed.error || 'Nothing here yet'} />}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} colors={[C.brand]} />}
        renderItem={({ item }) => item.type === 'news' ? <NewsCard item={item} /> : <PostCard post={item.post} onDeleted={feed.reload} />}
        contentContainerStyle={{ paddingBottom: 24 }}
      />
    </SafeAreaView>
  );
}

const h = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 },
  logo: { fontSize: 28, fontWeight: '900', color: C.brand, letterSpacing: -0.5 },
  tag: { fontSize: 9.5, fontWeight: '800', color: C.sub, letterSpacing: 2.4 },
  bell: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line },
  tabs: { paddingHorizontal: 14, gap: 8, paddingVertical: 12 },
  chip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 99, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  chipOn: { backgroundColor: C.brand, borderColor: C.brand },
  chipT: { fontWeight: '700', color: C.ink },
  starName: { fontSize: 12, fontWeight: '700', color: C.ink, marginTop: 6 },
  section: { fontSize: 18, fontWeight: '800', color: C.ink, marginHorizontal: 16, marginTop: 10, marginBottom: 10 },
});
