import { useCallback, useEffect, useRef, useState } from 'react';

/** Small async-data hook with loading/error/reload. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; loading: boolean; error: string | null; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    run().then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e) => { if (alive) setError(e?.message ?? String(e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [run, n]);
  return { data, loading, error, reload: () => setN((x) => x + 1) };
}

/** Milliseconds since the current item was shown. */
export function useStopwatch(key: unknown) {
  const start = useRef(Date.now());
  useEffect(() => { start.current = Date.now(); }, [key]);
  return () => Date.now() - start.current;
}

/** Re-render every `ms`. */
export function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [ms]);
}

/** Text-to-speech for English words (uses the device's built-in voices; no external service). */
export function speak(text: string) {
  if (!('speechSynthesis' in window)) return false;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.9;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
  return true;
}
