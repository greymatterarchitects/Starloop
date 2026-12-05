import { useCallback, useEffect, useRef, useState } from 'react';
import { get } from './api';

/** Fetch a path, keep the last good result, and expose reload for pull-to-refresh. */
export function useLoad<T = any>(path: string | null, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!!path);
  const alive = useRef(true);
  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try { const d = await get<T>(path); if (alive.current) { setData(d); setError(''); } }
    catch (e: any) { if (alive.current) setError(e.message); }
    finally { if (alive.current) setLoading(false); }
  }, [path, ...deps]);
  useEffect(() => { alive.current = true; reload(); return () => { alive.current = false; }; }, [reload]);
  return { data, setData, error, loading, reload };
}
