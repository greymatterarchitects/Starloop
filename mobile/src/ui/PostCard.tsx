import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ArrowUpRight, Heart, MessageCircle, MoreHorizontal, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { abs, ago, BASE, enc, post as send } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Avatar, C } from './kit';

const KIND: Record<string, string> = { campaign: 'Campaign', art: 'Fan art', meme: 'Meme', edit: 'Edit' };

export function PostCard({ post, onChange, onDeleted, full }: { post: any; onChange?: (p: any) => void; onDeleted?: () => void; full?: boolean }) {
  const { signedIn } = useAuth();
  const [p, setP] = useState(post);
  const update = (np: any) => { setP(np); onChange?.(np); };
  const need = () => { if (!signedIn) { router.push('/signin'); return true; } return false; };
  const like = async () => {
    if (need()) return;
    update({ ...p, liked: !p.liked, likes: p.likes + (p.liked ? -1 : 1) });
    try { update(await send(`/api/fans/posts/${p.id}/like`)); } catch { /* keep optimistic */ }
  };
  const share = async () => {
    await Share.share({ message: `${p.text ? p.text.slice(0, 80) + ' — ' : ''}${BASE}/post/${p.id}` });
    if (signedIn) send(`/api/fans/posts/${p.id}/share`).catch(() => {});
  };
  const menu = () => {
    const opts: any[] = [];
    if (p.canDelete) opts.push({ text: 'Delete post', style: 'destructive', onPress: () => Alert.alert('Delete this post?', 'Stars earned for it are taken back.', [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { try { await send(`/api/fans/posts/${p.id}/delete`); onDeleted?.(); } catch (e: any) { Alert.alert(e.message); } } }]) });
    if (!p.canEdit && signedIn) opts.push({ text: 'Report', onPress: async () => { try { await send('/api/fans/report', { kind: 'post', target: p.id, author: p.user?.id, reason: 'other' }); Alert.alert('Thanks', 'We’ll review it.'); } catch (e: any) { Alert.alert(e.message); } } });
    opts.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Post', undefined, opts);
  };
  const open = () => !full && router.push(`/post/${p.id}`);
  return (
    <View style={st.card}>
      <View style={st.head}>
        <Pressable onPress={() => router.push(`/star/${enc(p.starId)}`)}><Avatar src={p.user?.avatar} name={p.user?.name} size={40} /></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={st.name} numberOfLines={1}>{p.user?.name || 'Fan'}</Text>
          <Text style={st.meta} numberOfLines={1} onPress={() => router.push(`/star/${enc(p.starId)}`)}>in {p.starName} Fan Club · {ago(p.at)}{p.edited ? ' · edited' : ''}</Text>
        </View>
        {KIND[p.kind] ? <Text style={st.tag}>{KIND[p.kind]}</Text> : null}
        <Pressable hitSlop={10} onPress={menu}><MoreHorizontal color={C.sub} size={20} /></Pressable>
      </View>
      <Pressable onPress={open}>
        {p.title ? <Text style={st.title}>{p.title}</Text> : null}
        {p.text ? <Text style={st.text} numberOfLines={full ? undefined : 6}>{p.text}</Text> : null}
        {p.image ? <Image source={{ uri: abs(p.image) }} style={st.img} contentFit="cover" transition={200} /> : null}
      </Pressable>
      {p.kind === 'campaign' && p.goal ? (
        <View style={{ marginTop: 10 }}>
          <View style={st.bar}><View style={[st.barIn, { width: `${Math.min(100, (p.backers / p.goal) * 100)}%` }]} /></View>
          <Text style={st.meta}>{p.backers} / {p.goal} fans backing</Text>
        </View>
      ) : null}
      <View style={st.actions}>
        <Pressable style={st.act} onPress={like}><Heart size={20} color={p.liked ? C.brand2 : C.sub} fill={p.liked ? C.brand2 : 'transparent'} /><Text style={st.actT}>{p.likes || ''}</Text></Pressable>
        <Pressable style={st.act} onPress={open}><MessageCircle size={20} color={C.sub} /><Text style={st.actT}>{p.comments?.length || ''}</Text></Pressable>
        <Pressable style={st.act} onPress={share}><Share2 size={20} color={C.sub} /><Text style={st.actT}>{p.shares || ''}</Text></Pressable>
      </View>
    </View>
  );
}

export function NewsCard({ item }: { item: any }) {
  return (
    <Pressable style={st.card} onPress={() => WebBrowser.openBrowserAsync(item.url)}>
      <View style={st.head}>
        <Pressable onPress={() => router.push(`/star/${enc(item.star.id)}`)}><Avatar src={item.star?.image} name={item.star?.name} size={40} /></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={st.name} numberOfLines={1}>{item.star?.name}</Text>
          <Text style={st.meta} numberOfLines={1}>{item.reason || item.source} · {ago(item.at)}</Text>
        </View>
      </View>
      <Text style={st.title}>{item.title}</Text>
      {item.summary ? <Text style={st.text} numberOfLines={3}>{item.summary}</Text> : null}
      {item.image ? <Image source={{ uri: item.image }} style={st.img} contentFit="cover" transition={200} /> : null}
      <View style={[st.actions, { justifyContent: 'space-between' }]}>
        <Text style={st.meta}>{item.source}</Text>
        <View style={st.act}><Text style={[st.actT, { color: C.brand, fontWeight: '800' }]}>Read</Text><ArrowUpRight size={18} color={C.brand} /></View>
      </View>
    </Pressable>
  );
}

export const st = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 22, padding: 14, marginHorizontal: 14, marginBottom: 12, borderWidth: 1, borderColor: C.line },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  name: { fontWeight: '800', color: C.ink, fontSize: 15 },
  meta: { color: C.sub, fontSize: 12.5 },
  tag: { backgroundColor: C.soft, color: C.brand, fontWeight: '800', fontSize: 11, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, overflow: 'hidden' },
  title: { fontWeight: '800', color: C.ink, fontSize: 16, marginBottom: 4 },
  text: { color: C.ink, fontSize: 15, lineHeight: 21 },
  img: { width: '100%', aspectRatio: 4 / 3, borderRadius: 16, marginTop: 10, backgroundColor: C.soft },
  actions: { flexDirection: 'row', gap: 22, marginTop: 12, alignItems: 'center' },
  act: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actT: { color: C.sub, fontWeight: '700' },
  bar: { height: 8, borderRadius: 4, backgroundColor: C.soft, overflow: 'hidden', marginBottom: 4 },
  barIn: { height: 8, backgroundColor: C.brand },
});
