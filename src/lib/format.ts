export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatMegapixels(width: number, height: number): string {
  if (!width || !height) return 'Unknown';
  const mp = (width * height) / 1_000_000;
  return mp >= 1 ? `${mp.toFixed(1)} MP` : `${Math.round((width * height) / 1000)} KP`;
}

export function formatDateShort(timestamp: number): string {
  if (!timestamp) return 'Unknown date';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(timestamp));
}

export function formatDateFull(timestamp: number): string {
  if (!timestamp) return 'Unknown';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function formatMonthHeading(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'long',
  }).format(new Date(timestamp));
}

export function formatMimeLabel(mimeType: string, filename: string): string {
  const fromMime = mimeType.split('/')[1]?.toUpperCase();
  if (fromMime) {
    if (fromMime === 'JPEG') return 'JPG';
    if (fromMime === 'SVG+XML') return 'SVG';
    return fromMime;
  }
  const ext = filename.split('.').pop()?.toUpperCase();
  return ext || 'IMAGE';
}

export function formatPhotoCount(count: number): string {
  return `${count} ${count === 1 ? 'photo' : 'photos'}`;
}

export function formatGps(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lng).toFixed(5)}° ${lngDir}`;
}
