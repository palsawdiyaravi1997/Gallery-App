import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { useThumbnailUrl } from '../hooks/usePhotoUrl';

interface VaultImageProps {
  photoId: string;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export function VaultImage({ photoId, alt, className = '', loading = 'lazy' }: VaultImageProps) {
  const { url, loading: blobLoading } = useThumbnailUrl(photoId);
  const [decodeError, setDecodeError] = useState(false);

  if (blobLoading && !url) {
    return (
      <div
        className={`bg-zinc-200/70 dark:bg-zinc-800/80 animate-pulse ${className}`}
        aria-hidden="true"
      />
    );
  }

  if (!url || decodeError) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 bg-zinc-100 dark:bg-zinc-900 text-zinc-400 dark:text-zinc-500 p-3 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <ImageOff className="w-5 h-5 shrink-0" aria-hidden="true" />
        <span className="text-[11px] leading-tight line-clamp-2 break-all">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      loading={loading}
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setDecodeError(true)}
      className={className}
    />
  );
}
