import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { post } from '@/lib/api';
import { useLoad } from '@/lib/useLoad';
import { ChatView } from '@/ui/ChatView';
import { Loading } from '@/ui/kit';

export default function DM() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const d = useLoad<any>(`/api/fans/dm/${id}`);
  useEffect(() => { const t = setInterval(d.reload, 4000); return () => clearInterval(t); }, [d.reload]);
  if (!d.data) return <Loading />;
  return (
    <>
      <Stack.Screen options={{ title: d.data.user?.name || name || 'Message' }} />
      <ChatView
        messages={d.data.messages}
        onSend={async (text) => { await post(`/api/fans/dm/${id}`, { text }); await d.reload(); }}
        onDelete={async (m) => { await post(`/api/fans/dm/${id}/${m.id}/delete`); await d.reload(); }}
        onReport={async (m) => { await post('/api/fans/report', { kind: 'message', target: m.id, text: m.text, author: id, reason: 'other' }); }}
      />
    </>
  );
}
