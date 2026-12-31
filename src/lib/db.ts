import {
  DEFAULT_SETTINGS,
  type CategoryAccent,
  type CategoryRecord,
  type PhotoRecord,
  type VaultSettings,
} from '../types/vault';
import { extractExifFromBuffer, parseExifDate } from './exif';
import { computeSha256, generatePreviewAndHash } from './media';

const DB_NAME = 'folio_local_vault_db';
const DB_VERSION = 1;

const STORE_PHOTOS = 'photos';
const STORE_BLOBS = 'blobs';
const STORE_THUMBS = 'thumbnails';
const STORE_CATEGORIES = 'categories';
const STORE_SETTINGS = 'settings';

let dbPromise: Promise<IDBDatabase> | null = null;

function openVaultDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Persistent local storage (IndexedDB) is not available in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        const photoStore = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
        photoStore.createIndex('sha256', 'sha256', { unique: false });
        photoStore.createIndex('importedAt', 'importedAt', { unique: false });
        photoStore.createIndex('takenAt', 'takenAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_THUMBS)) {
        db.createObjectStore(STORE_THUMBS);
      }
      if (!db.objectStoreNames.contains(STORE_CATEGORIES)) {
        db.createObjectStore(STORE_CATEGORIES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open local photo database.'));
    };
  });
  return dbPromise;
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Database operation failed.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Database transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('Database transaction was aborted.'));
  });
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// --- Persistent Storage API ---
export async function getStorageQuota(): Promise<{
  quota: number | null;
  usage: number | null;
  persisted: boolean;
}> {
  let quota: number | null = null;
  let usage: number | null = null;
  let persisted = false;

  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      quota = typeof est.quota === 'number' ? est.quota : null;
      usage = typeof est.usage === 'number' ? est.usage : null;
    }
    if (navigator.storage?.persisted) {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    // Browser may restrict storage estimate inside some iframes
  }
  return { quota, usage, persisted };
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    return false;
  }
  return false;
}

// --- Load All Metadata ---
export async function loadVaultSnapshot(): Promise<{
  photos: PhotoRecord[];
  categories: CategoryRecord[];
  settings: VaultSettings;
}> {
  const db = await openVaultDB();
  const tx = db.transaction([STORE_PHOTOS, STORE_CATEGORIES, STORE_SETTINGS], 'readonly');

  const [photos, categories, settingsRows] = await Promise.all([
    reqToPromise<PhotoRecord[]>(tx.objectStore(STORE_PHOTOS).getAll()),
    reqToPromise<CategoryRecord[]>(tx.objectStore(STORE_CATEGORIES).getAll()),
    reqToPromise<Array<{ key: string; value: unknown }>>(tx.objectStore(STORE_SETTINGS).getAll()),
  ]);

  const settings: VaultSettings = { ...DEFAULT_SETTINGS };
  for (const row of settingsRows) {
    if (row.key in settings) {
      (settings as unknown as Record<string, unknown>)[row.key] = row.value;
    }
  }

  categories.sort((a, b) => b.updatedAt - a.updatedAt);

  return { photos, categories, settings };
}

// --- Blob Read (Original & Thumbnail) ---
export async function getPhotoThumbnailBlob(id: string): Promise<Blob | null> {
  const db = await openVaultDB();
  const tx = db.transaction([STORE_THUMBS, STORE_BLOBS], 'readonly');
  const thumb = await reqToPromise<Blob | undefined>(tx.objectStore(STORE_THUMBS).get(id));
  if (thumb) return thumb;
  const orig = await reqToPromise<Blob | undefined>(tx.objectStore(STORE_BLOBS).get(id));
  return orig ?? null;
}

export async function getPhotoOriginalBlob(id: string): Promise<Blob | null> {
  const db = await openVaultDB();
  const tx = db.transaction([STORE_BLOBS], 'readonly');
  const blob = await reqToPromise<Blob | undefined>(tx.objectStore(STORE_BLOBS).get(id));
  return blob ?? null;
}

// --- Import Original Photo (Permanent Independent Copy) ---
export interface ImportFileResult {
  status: 'imported' | 'duplicate_skipped';
  photo?: PhotoRecord;
}

export async function importSinglePhotoFile(
  file: File,
  targetCategoryIds: string[],
  options: { skipExactDuplicates: boolean; existingHashes: Set<string> }
): Promise<ImportFileResult> {
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i.test(file.name)) {
    throw new Error(`"${file.name}" is not a supported image format.`);
  }

  // Read exact binary bytes immediately so we never depend on temporary file references.
  const buffer = await file.arrayBuffer();
  if (buffer.byteLength === 0) {
    throw new Error(`"${file.name}" appears to be empty.`);
  }

  const sha256 = await computeSha256(buffer);
  if (options.skipExactDuplicates && options.existingHashes.has(sha256)) {
    return { status: 'duplicate_skipped' };
  }

  // Permanent independent Blob copy preserving 100% original bytes, resolution, and metadata
  const mimeType = file.type || 'application/octet-stream';
  const originalBlob = new Blob([buffer], { type: mimeType });

  const exif = extractExifFromBuffer(buffer);
  const exifTimestamp = parseExifDate(exif.dateTimeOriginal);
  const takenAt = exifTimestamp ?? (file.lastModified > 0 ? file.lastModified : Date.now());

  let width = 0;
  let height = 0;
  let thumbnailBlob: Blob = originalBlob;
  let dhash: string | null = null;

  try {
    const preview = await generatePreviewAndHash(originalBlob);
    width = preview.width;
    height = preview.height;
    thumbnailBlob = preview.thumbnailBlob;
    dhash = preview.dhash;
  } catch {
    // Some exotic formats (e.g., HEIC in non-Safari browsers) may not decode in canvas.
    // Still save the untouched original binary copy safely!
    thumbnailBlob = originalBlob;
  }

  const id = createId();
  const record: PhotoRecord = {
    id,
    name: file.name || `photo-${Date.now()}.jpg`,
    mimeType,
    fileSize: originalBlob.size,
    thumbSize: thumbnailBlob.size,
    width,
    height,
    sha256,
    dhash,
    takenAt,
    importedAt: Date.now(),
    categoryIds: Array.from(new Set(targetCategoryIds)),
    caption: '',
    exif,
  };

  const db = await openVaultDB();
  const tx = db.transaction([STORE_PHOTOS, STORE_BLOBS, STORE_THUMBS], 'readwrite');
  tx.objectStore(STORE_PHOTOS).put(record);
  tx.objectStore(STORE_BLOBS).put(originalBlob, id);
  tx.objectStore(STORE_THUMBS).put(thumbnailBlob, id);
  await txDone(tx);

  options.existingHashes.add(sha256);
  return { status: 'imported', photo: record };
}

// --- Photo Updates & Deletion ---
export async function updatePhotoRecords(records: PhotoRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openVaultDB();
  const tx = db.transaction([STORE_PHOTOS], 'readwrite');
  const store = tx.objectStore(STORE_PHOTOS);
  for (const r of records) {
    store.put(r);
  }
  await txDone(tx);
}

export async function deletePhotosPermanently(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openVaultDB();
  const tx = db.transaction([STORE_PHOTOS, STORE_BLOBS, STORE_THUMBS, STORE_CATEGORIES], 'readwrite');
  const photoStore = tx.objectStore(STORE_PHOTOS);
  const blobStore = tx.objectStore(STORE_BLOBS);
  const thumbStore = tx.objectStore(STORE_THUMBS);
  const catStore = tx.objectStore(STORE_CATEGORIES);

  const deletedSet = new Set(ids);
  for (const id of ids) {
    photoStore.delete(id);
    blobStore.delete(id);
    thumbStore.delete(id);
  }

  // Clear coverPhotoId references if deleted
  const categories = await reqToPromise<CategoryRecord[]>(catStore.getAll());
  for (const cat of categories) {
    if (cat.coverPhotoId && deletedSet.has(cat.coverPhotoId)) {
      catStore.put({ ...cat, coverPhotoId: null, updatedAt: Date.now() });
    }
  }

  await txDone(tx);
}

// --- Category CRUD ---
export async function createCategory(input: {
  name: string;
  description?: string;
  accent: CategoryAccent;
}): Promise<CategoryRecord> {
  const now = Date.now();
  const category: CategoryRecord = {
    id: createId(),
    name: input.name.trim(),
    description: (input.description ?? '').trim(),
    coverPhotoId: null,
    accent: input.accent,
    createdAt: now,
    updatedAt: now,
  };
  const db = await openVaultDB();
  const tx = db.transaction([STORE_CATEGORIES], 'readwrite');
  tx.objectStore(STORE_CATEGORIES).put(category);
  await txDone(tx);
  return category;
}

export async function updateCategory(category: CategoryRecord): Promise<CategoryRecord> {
  const updated: CategoryRecord = { ...category, updatedAt: Date.now() };
  const db = await openVaultDB();
  const tx = db.transaction([STORE_CATEGORIES], 'readwrite');
  tx.objectStore(STORE_CATEGORIES).put(updated);
  await txDone(tx);
  return updated;
}

export async function deleteCategory(
  categoryId: string,
  options: { deleteExclusivePhotos: boolean }
): Promise<{ removedCategoryId: string; deletedPhotoIds: string[]; updatedPhotos: PhotoRecord[] }> {
  const db = await openVaultDB();
  const tx = db.transaction(
    [STORE_CATEGORIES, STORE_PHOTOS, STORE_BLOBS, STORE_THUMBS],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const photoStore = tx.objectStore(STORE_PHOTOS);
  const blobStore = tx.objectStore(STORE_BLOBS);
  const thumbStore = tx.objectStore(STORE_THUMBS);

  const allPhotos = await reqToPromise<PhotoRecord[]>(photoStore.getAll());
  const deletedPhotoIds: string[] = [];
  const updatedPhotos: PhotoRecord[] = [];

  for (const photo of allPhotos) {
    if (!photo.categoryIds.includes(categoryId)) continue;
    const remaining = photo.categoryIds.filter((cid) => cid !== categoryId);
    if (options.deleteExclusivePhotos && remaining.length === 0) {
      photoStore.delete(photo.id);
      blobStore.delete(photo.id);
      thumbStore.delete(photo.id);
      deletedPhotoIds.push(photo.id);
    } else {
      const next = { ...photo, categoryIds: remaining };
      photoStore.put(next);
      updatedPhotos.push(next);
    }
  }

  catStore.delete(categoryId);
  await txDone(tx);
  return { removedCategoryId: categoryId, deletedPhotoIds, updatedPhotos };
}

// --- Settings Persistence ---
export async function saveSetting<K extends keyof VaultSettings>(
  key: K,
  value: VaultSettings[K]
): Promise<void> {
  const db = await openVaultDB();
  const tx = db.transaction([STORE_SETTINGS], 'readwrite');
  tx.objectStore(STORE_SETTINGS).put({ key, value });
  await txDone(tx);
}

// --- Clear Entire Vault (never touches device gallery) ---
export async function clearEntireVault(): Promise<void> {
  const db = await openVaultDB();
  const tx = db.transaction(
    [STORE_PHOTOS, STORE_BLOBS, STORE_THUMBS, STORE_CATEGORIES],
    'readwrite'
  );
  tx.objectStore(STORE_PHOTOS).clear();
  tx.objectStore(STORE_BLOBS).clear();
  tx.objectStore(STORE_THUMBS).clear();
  tx.objectStore(STORE_CATEGORIES).clear();
  await txDone(tx);
}
