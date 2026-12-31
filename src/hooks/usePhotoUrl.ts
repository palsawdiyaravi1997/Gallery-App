import { useEffect, useState } from 'react';
import { getPhotoOriginalBlob, getPhotoThumbnailBlob } from '../lib/db';

const thumbCache = new Map<string, string>();
const thumbPending = new Map<string, Promise<string | null>>();

export function invalidatePhotoUrlCache(photoIds?: string[]): void {
  if (!photoIds) {
    for (const url of thumbCache.values()) {
      URL.revokeObjectURL(url);
    }
    thumbCache.clear();
    return;
  }
  for (const id of photoIds) {
    const existing = thumbCache.get(id);
    if (existing) {
      URL.revokeObjectURL(existing);
      thumbCache.delete(id);
    }
  }
}

function loadThumbnailUrl(photoId: string): Promise<string | null> {
  const cached = thumbCache.get(photoId);
  if (cached) return Promise.resolve(cached);

  const inflight = thumbPending.get(photoId);
  if (inflight) return inflight;

  const task = getPhotoThumbnailBlob(photoId)
    .then((blob) => {
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      thumbCache.set(photoId, url);
      return url;
    })
    .catch(() => null)
    .finally(() => {
      thumbPending.delete(photoId);
    });

  thumbPending.set(photoId, task);
  return task;
}

export function useThumbnailUrl(photoId: string | null | undefined): {
  url: string | null;
  loading: boolean;
} {
  const [state, setState] = useState<{ url: string | null; loading: boolean }>(() => {
    if (!photoId) return { url: null, loading: false };
    const cached = thumbCache.get(photoId);
    return cached ? { url: cached, loading: false } : { url: null, loading: true };
  });

  useEffect(() => {
    if (!photoId) {
      setState({ url: null, loading: false });
      return;
    }

    const cached = thumbCache.get(photoId);
    if (cached) {
      setState({ url: cached, loading: false });
      return;
    }

    let cancelled = false;
    setState({ url: null, loading: true });

    loadThumbnailUrl(photoId).then((resolved) => {
      if (!cancelled) {
        setState({ url: resolved, loading: false });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [photoId]);

  return state;
}

export function useOriginalPhotoUrl(photoId: string | null | undefined): {
  url: string | null;
  loading: boolean;
  error: boolean;
} {
  const [state, setState] = useState<{ url: string | null; loading: boolean; error: boolean }>({
    url: null,
    loading: Boolean(photoId),
    error: false,
  });

  useEffect(() => {
    if (!photoId) {
      setState({ url: null, loading: false, error: false });
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setState({ url: null, loading: true, error: false });

    getPhotoOriginalBlob(photoId)
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setState({ url: null, loading: false, error: true });
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl, loading: false, error: false });
      })
      .catch(() => {
        if (!cancelled) setState({ url: null, loading: false, error: true });
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [photoId]);

  return state;
}
