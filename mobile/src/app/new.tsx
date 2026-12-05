import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { ImagePlus, Search, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { enc, get, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/useLoad';
import { Avatar, Btn, C, Field, s } from '@/ui/kit';

const KINDS = [['post', 'Post'], ['campaign', 'Campaign'], ['art', 'Fan art'], ['meme', 'Meme'], ['edit', 'Edit']];

export default function NewPost() {
  const params = useLocalSearchParams<{ star?: string }>();
  const { signedIn, session } = useAuth();
  const [star, setStar] = useState<any>(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [kind, setKind] = useState('post');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('100');
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const trending = useLoad<any>('/api/fanbase?industry=tollywood&limit=12');
  const contest = ['art', 'meme', 'edit'].includes(kind);

  useEffect(() => { if (params.star) get(`/api/stars/${enc(params.star)}`).then((x) => x.id && setStar(x)).catch(() => {}); }, [params.star]);
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => get<any[]>(`/api/search?q=${enc(q.trim())}`).then((d) => setResults((d || []).filter((x) => x.kind === 'star' || !x.kind))).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);

  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true, allowsEditing: true });
    if (!r.canceled && r.assets[0]?.base64) setImage(`data:${r.assets[0].mimeType || 'image/jpeg'};base64,${r.assets[0].base64}`);
  };
  const submit = async () => {
    if (!signedIn) return router.push('/signin');
    if (!star) return setErr('Pick which star’s club to post in');
    if (!text.trim() && !image) return setErr('Write something or add a photo');
    if (contest && !image) return setErr('Add your image first');
    if (kind === 'campaign' && !title.trim()) return setErr('Give your campaign a title');
    setBusy(true); setErr('');
    try {
      const p = await post(`/api/fans/club/${enc(star.id)}/posts`, { text, kind, image, title, goal: Number(goal), starName: star.name, starImage: star.image });
      router.replace(`/post/${p.id}`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
      {!session ? <Text style={{ color: C.sub }}>You’ll be asked to sign in before posting.</Text> : null}
      <Text style={n.label}>1 · Choose a club</Text>
      {star ? (
        <View style={n.picked}>
          <Avatar src={star.image} name={star.name} size={44} />
          <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink }}>{star.name}</Text><Text style={{ color: C.sub }}>{star.industryLabel} · {star.role}</Text></View>
          <Pressable onPress={() => setStar(null)} hitSlop={10}><X size={18} color={C.sub} /></Pressable>
        </View>
      ) : (
        <>
          <View style={n.search}><Search size={16} color={C.sub} /><TextInput value={q} onChangeText={setQ} placeholder="Search a star…" placeholderTextColor="#a69fbf" style={{ flex: 1, fontSize: 15, color: C.ink, paddingVertical: 10 }} /></View>
          <View style={n.grid}>
            {(results.length ? results : trending.data?.stars || []).slice(0, 12).map((x: any) => (
              <Pressable key={x.id} onPress={() => setStar(x)} style={{ width: '25%', alignItems: 'center', marginBottom: 12 }}>
                <Avatar src={x.image} name={x.name} size={54} /><Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', marginTop: 4, color: C.ink }}>{x.name}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      <Text style={n.label}>2 · What are you sharing?</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {KINDS.map(([k, l]) => (
          <Pressable key={k} onPress={() => setKind(k)} style={[n.chip, kind === k && { backgroundColor: C.brand, borderColor: C.brand }]}>
            <Text style={{ fontWeight: '700', color: kind === k ? '#fff' : C.ink }}>{l}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {kind === 'campaign' ? <Field value={title} onChangeText={setTitle} maxLength={80} placeholder="Campaign title, e.g. 500 fans for the FDFS" /> : null}
      <Field value={text} onChangeText={(t) => { setErr(''); setText(t); }} multiline maxLength={1000} placeholder={star ? `What's on your mind about ${star.name}?` : 'What’s on your mind?'} />
      {kind === 'campaign' ? <Field label="Goal (fans)" value={goal} onChangeText={setGoal} keyboardType="number-pad" /> : null}
      {image ? (
        <View><Image source={{ uri: image }} style={{ width: '100%', aspectRatio: 1, borderRadius: 18 }} /><Pressable onPress={() => setImage(null)} style={n.rm}><X size={16} color="#fff" /></Pressable></View>
      ) : (
        <Pressable onPress={pick} style={n.drop}><ImagePlus size={28} color={C.brand} /><Text style={{ fontWeight: '800', color: C.brand }}>{contest ? 'Upload your image' : 'Add a photo'}</Text></Pressable>
      )}
      {err ? <Text style={s.error}>{err}</Text> : null}
      <Btn title={busy ? 'Posting…' : kind === 'campaign' ? 'Launch campaign' : 'Share post'} busy={busy} onPress={submit} />
      <View style={{ height: 30 }} />
    </ScrollView>
  );
}

const n = StyleSheet.create({
  label: { fontWeight: '800', color: C.ink, fontSize: 16 },
  picked: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', padding: 12, borderRadius: 18, borderWidth: 1, borderColor: C.line },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1.5, borderColor: C.line },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 99, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' },
  drop: { alignItems: 'center', gap: 6, padding: 28, borderRadius: 18, borderWidth: 2, borderStyle: 'dashed', borderColor: C.brand, backgroundColor: C.soft },
  rm: { position: 'absolute', top: 10, right: 10, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 99, padding: 6 },
});
