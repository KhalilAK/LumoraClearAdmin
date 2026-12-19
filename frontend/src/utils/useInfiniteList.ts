import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";

export const BATCH_SIZE = 25;
const MAX_REFRESH = 100;

export interface Batch<T> {
  rows: T[];
  hasMore: boolean;
  total?: number; // unknown for GitHub commits
}

interface Loaded<T> extends Batch<T> {
  key: string;
  fetched: number; // rows received, including any dropped as repeats
}

export interface InfiniteList<T> {
  rows: T[] | null; // null until the first batch arrives
  total?: number;
  hasMore: boolean;
  loading: boolean;
  error: string | null;
  loadMore: () => void;
  refresh: () => void;
}

// A list that grows one batch at a time. `key` names what is being listed
// (table, filters, search): changing it starts over. Pass null to wait.
export function useInfiniteList<T>(
  key: string | null,
  load: (offset: number, limit: number) => Promise<Batch<T>>,
  idOf: (row: T) => string
): InfiniteList<T> {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ load, idOf });
  latest.current = { load, idOf };
  const runId = useRef(0); // bumping it makes any request in flight be ignored

  // With no `previous`, the result replaces the list instead of extending it.
  const fetchBatch = useCallback(async (forKey: string, limit: number, previous?: Loaded<T>) => {
    const id = ++runId.current;
    setLoading(true);
    setError(null);
    try {
      const batch = await latest.current.load(previous?.fetched ?? 0, limit);
      if (id !== runId.current) return;
      // New records push older ones down, so a batch can repeat the last one's end.
      const seen = new Set(previous?.rows.map(latest.current.idOf));
      const fresh = batch.rows.filter((row) => !seen.has(latest.current.idOf(row)));
      setLoaded({
        key: forKey,
        rows: [...(previous?.rows ?? []), ...fresh],
        fetched: (previous?.fetched ?? 0) + batch.rows.length,
        hasMore: batch.hasMore && batch.rows.length > 0,
        total: batch.total,
      });
    } catch (err) {
      if (id === runId.current) setError(err instanceof ApiError ? err.message : "Couldn't load this list");
    } finally {
      if (id === runId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (key === null) return;
    void fetchBatch(key, BATCH_SIZE);
    return () => {
      runId.current++;
    };
  }, [key, fetchBatch]);

  const current = loaded && loaded.key === key ? loaded : null;

  return {
    rows: current?.rows ?? null,
    total: current?.total,
    hasMore: current?.hasMore ?? false,
    loading,
    error,
    loadMore: () => {
      if (key !== null && current?.hasMore && !loading) void fetchBatch(key, BATCH_SIZE, current);
    },
    refresh: () => {
      // Reload about as much as is showing, so the page doesn't jump.
      if (key !== null) void fetchBatch(key, Math.min(MAX_REFRESH, Math.max(BATCH_SIZE, current?.rows.length ?? 0)));
    },
  };
}
