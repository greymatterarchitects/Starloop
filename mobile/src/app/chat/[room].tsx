import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/useLoad';
import { ChatView } from '@/ui/ChatView';
import { Loading } from '@/ui/kit';

export default function Room() {
  const { room, label } = useLocalSearchParams<{ room: string; label?: string }>();
  const { session, signedIn } = useAuth();
  const d = useLoad<any[]>(`/api/chat/${room}/messages`);
  useEffect(() => { const t = setInterval(d.reload, 3000); return () => clearInterval(t); }, [d.reload]);
  if (!d.data) return <Loading />;
  const me = session?.user?.id;
  return (
    <>
      <Stack.Screen options={{ title: label || 'Chat' }} />
      <ChatView
        showNames
        messages={d.data.map((m: any) => ({ ...m, mine: !!me && m.userId === me }))}
        onSend={async (text) => { if (!signedIn) { router.push('/signin'); return; } await post(`/api/chat/${room}`, { text }); await d.reload(); }}
        onDelete={async (m) => { await post(`/api/chat/${room}/${m.id}/delete`); await d.reload(); }}
        onReport={signedIn ? async (m: any) => { await post('/api/fans/report', { kind: 'chat', target: `${room}:${m.id}`, text: m.text, author: m.userId, reason: 'other' }); } : undefined}
      />
    </>
  );
}
