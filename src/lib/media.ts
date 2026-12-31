import type { DuplicateGroup, PhotoRecord } from '../types/vault';

export async function computeSha256(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(hashBuffer);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }
  // Fallback FNV-1a style digest for restricted contexts without SubtleCrypto
  const bytes = new Uint8Array(buffer);
  let h1 = 0xdeadbeef ^ bytes.length;
  let h2 = 0x41c6ce57 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    const ch = bytes[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}-${bytes.length.toString(16)}`;
}

async function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface ProcessedImagePreview {
  width: number;
  height: number;
  thumbnailBlob: Blob;
  dhash: string | null;
}

export async function generatePreviewAndHash(blob: Blob): Promise<ProcessedImagePreview> {
  const img = await loadImageElement(blob);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  // Generate crisp fast-scrolling thumbnail (max 560px longest edge).
  // The original Blob is stored completely untouched separately.
  const maxDim = 560;
  const scale = Math.min(1, maxDim / Math.max(width || 1, height || 1));
  const thumbW = Math.max(1, Math.round((width || 1) * scale));
  const thumbH = Math.max(1, Math.round((height || 1) * scale));

  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const ctx = thumbCanvas.getContext('2d');
  let thumbnailBlob: Blob = blob;

  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, thumbW, thumbH);
    const encoded = await new Promise<Blob | null>((resolve) => {
      thumbCanvas.toBlob(resolve, 'image/webp', 0.82);
    });
    if (encoded && encoded.size > 0 && encoded.size < blob.size) {
      thumbnailBlob = encoded;
    } else if (!encoded) {
      const jpegFallback = await new Promise<Blob | null>((resolve) => {
        thumbCanvas.toBlob(resolve, 'image/jpeg', 0.82);
      });
      if (jpegFallback && jpegFallback.size > 0 && jpegFallback.size < blob.size) {
        thumbnailBlob = jpegFallback;
      }
    }
  }

  // Compute 64-bit perceptual difference hash (dHash) on a 9x8 grayscale grid
  let dhash: string | null = null;
  try {
    const hashCanvas = document.createElement('canvas');
    hashCanvas.width = 9;
    hashCanvas.height = 8;
    const hCtx = hashCanvas.getContext('2d', { willReadFrequently: true });
    if (hCtx) {
      hCtx.drawImage(img, 0, 0, 9, 8);
      const data = hCtx.getImageData(0, 0, 9, 8).data;
      let bits = '';
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const i1 = (y * 9 + x) * 4;
          const i2 = (y * 9 + (x + 1)) * 4;
          const l1 = 0.299 * data[i1] + 0.587 * data[i1 + 1] + 0.114 * data[i1 + 2];
          const l2 = 0.299 * data[i2] + 0.587 * data[i2 + 1] + 0.114 * data[i2 + 2];
          bits += l1 > l2 ? '1' : '0';
        }
      }
      // Convert 64-bit binary string to 16-char hex string
      let hex = '';
      for (let i = 0; i < 64; i += 4) {
        hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
      }
      dhash = hex;
    }
  } catch {
    dhash = null;
  }

  return { width, height, thumbnailBlob, dhash };
}

export function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let xor = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (xor > 0) {
      dist += xor & 1;
      xor >>= 1;
    }
  }
  return dist;
}

export function detectDuplicates(
  photos: PhotoRecord[],
  similarityThreshold = 6
): { exactGroups: DuplicateGroup[]; similarGroups: DuplicateGroup[] } {
  // 1. Exact duplicates by SHA-256
  const bySha = new Map<string, PhotoRecord[]>();
  for (const photo of photos) {
    if (!photo.sha256) continue;
    const list = bySha.get(photo.sha256);
    if (list) list.push(photo);
    else bySha.set(photo.sha256, [photo]);
  }

  const exactGroups: DuplicateGroup[] = [];
  const exactPhotoIds = new Set<string>();

  for (const [sha, list] of bySha.entries()) {
    if (list.length > 1) {
      const sorted = [...list].sort((a, b) => a.importedAt - b.importedAt);
      const reclaimableBytes = sorted.slice(1).reduce((sum, p) => sum + p.fileSize + p.thumbSize, 0);
      exactGroups.push({
        id: `exact-${sha.slice(0, 12)}`,
        kind: 'exact',
        key: sha,
        photos: sorted,
        reclaimableBytes,
      });
      sorted.forEach((p) => exactPhotoIds.add(p.id));
    }
  }

  exactGroups.sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);

  // 2. Visually similar duplicates using union-find on dHash (excluding already grouped exact dupes except 1 representative)
  const candidates: PhotoRecord[] = [];
  const seenExact = new Set<string>();
  for (const photo of photos) {
    if (!photo.dhash) continue;
    if (exactPhotoIds.has(photo.id)) {
      if (seenExact.has(photo.sha256)) continue;
      seenExact.add(photo.sha256);
    }
    candidates.push(photo);
  }

  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let curr = id;
    while (parent.get(curr) !== curr) {
      curr = parent.get(curr) ?? curr;
    }
    return curr;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const p of candidates) parent.set(p.id, p.id);

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];
      if (!a.dhash || !b.dhash || a.sha256 === b.sha256) continue;
      const dist = hammingDistanceHex(a.dhash, b.dhash);
      if (dist <= similarityThreshold) {
        union(a.id, b.id);
      }
    }
  }

  const clusters = new Map<string, PhotoRecord[]>();
  for (const p of candidates) {
    const root = find(p.id);
    const list = clusters.get(root);
    if (list) list.push(p);
    else clusters.set(root, [p]);
  }

  const similarGroups: DuplicateGroup[] = [];
  for (const [root, list] of clusters.entries()) {
    if (list.length > 1) {
      // Keep highest resolution & largest file first
      const sorted = [...list].sort(
        (a, b) => b.width * b.height - a.width * a.height || b.fileSize - a.fileSize
      );
      const reclaimableBytes = sorted.slice(1).reduce((sum, p) => sum + p.fileSize + p.thumbSize, 0);
      similarGroups.push({
        id: `sim-${root.slice(0, 12)}`,
        kind: 'similar',
        key: root,
        photos: sorted,
        reclaimableBytes,
      });
    }
  }

  similarGroups.sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);

  return { exactGroups, similarGroups };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
