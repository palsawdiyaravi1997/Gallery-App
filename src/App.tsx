import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderKanban,
  ImagePlus,
  Images,
  Loader2,
  Plus,
  Settings,
  WifiOff,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type ActiveTab,
  type CategoryAccent,
  type CategoryRecord,
  type ImportProgressState,
  type PhotoRecord,
  type SortDirection,
  type SortField,
  type StorageStats,
  type VaultSettings,
} from './types/vault';
import {
  clearEntireVault,
  createCategory,
  deleteCategory,
  deletePhotosPermanently,
  getPhotoOriginalBlob,
  getStorageQuota,
  importSinglePhotoFile,
  loadVaultSnapshot,
  requestPersistentStorage,
  saveSetting,
  updateCategory,
  updatePhotoRecords,
} from './lib/db';
import { triggerBlobDownload } from './lib/media';
import { formatPhotoCount } from './lib/format';
import { invalidatePhotoUrlCache } from './hooks/usePhotoUrl';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { CategoriesView } from './components/CategoriesView';
import { GalleryView } from './components/GalleryView';
import { SettingsView } from './components/SettingsView';
import { CategoryModal } from './components/CategoryModal';
import { ImportModal } from './components/ImportModal';
import { MoveCopyModal } from './components/MoveCopyModal';
import { DuplicatesSheet } from './components/DuplicatesSheet';
import { PhotoViewer } from './components/PhotoViewer';
import { ConfirmDialog } from './components/ConfirmDialog';

type ConfirmState =
  | { kind: 'deletePhotos'; ids: string[]; label: string; removeFromCategoryOnly?: string | null }
  | { kind: 'deleteCategory'; category: CategoryRecord; exclusiveCount: number }
  | { kind: 'clearVault' }
  | null;

export default function App() {
  const isOnline = useOnlineStatus();

  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [settings, setSettings] = useState<VaultSettings>(DEFAULT_SETTINGS);
  const [quota, setQuota] = useState<{ quota: number | null; usage: number | null; persisted: boolean }>({
    quota: null,
    usage: null,
    persisted: false,
  });

  // Navigation state
  const [activeTab, setActiveTab] = useState<ActiveTab>('categories');
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [uncategorizedOnly, setUncategorizedOnly] = useState(false);

  // Modals & sheets
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryRecord | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importTargetIds, setImportTargetIds] = useState<string[]>([]);
  const [importProgress, setImportProgress] = useState<ImportProgressState | null>(null);

  const [moveCopyState, setMoveCopyState] = useState<{
    open: boolean;
    mode: 'move' | 'copy';
    photoIds: string[];
    sourceCategoryId: string | null;
  }>({ open: false, mode: 'move', photoIds: [], sourceCategoryId: null });

  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [viewerState, setViewerState] = useState<{
    photos: PhotoRecord[];
    index: number;
  } | null>(null);

  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [gallerySelectMode, setGallerySelectMode] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Load vault database on mount
  const refreshQuota = useCallback(async () => {
    const q = await getStorageQuota();
    setQuota(q);
  }, []);

  const hydrate = useCallback(async () => {
    setBooting(true);
    setBootError(null);
    try {
      const snap = await loadVaultSnapshot();
      setPhotos(snap.photos);
      setCategories(snap.categories);
      setSettings(snap.settings);
      await refreshQuota();
    } catch (err) {
      setBootError(
        err instanceof Error
          ? err.message
          : 'Could not open local photo storage on this device.'
      );
    } finally {
      setBooting(false);
    }
  }, [refreshQuota]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Apply light / dark / system theme to <html>
  useEffect(() => {
    const apply = () => {
      const prefersDark =
        window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark =
        settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', isDark);
      try {
        localStorage.setItem('folio-theme', settings.theme);
      } catch {
        // Ignore storage errors
      }
    };
    apply();

    if (settings.theme === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
    return undefined;
  }, [settings.theme]);

  // Derived metrics
  const photoCountsByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const cat of categories) map.set(cat.id, 0);
    for (const photo of photos) {
      for (const cid of photo.categoryIds) {
        map.set(cid, (map.get(cid) ?? 0) + 1);
      }
    }
    return map;
  }, [categories, photos]);

  const exactDuplicateCount = useMemo(() => {
    const seen = new Set<string>();
    let extras = 0;
    for (const p of photos) {
      if (!p.sha256) continue;
      if (seen.has(p.sha256)) extras++;
      else seen.add(p.sha256);
    }
    return extras;
  }, [photos]);

  const stats: StorageStats = useMemo(() => {
    let originalBytes = 0;
    let thumbnailBytes = 0;
    let uncategorizedCount = 0;
    let uncategorizedBytes = 0;

    const bytesByCat = new Map<string, number>();
    const countByCat = new Map<string, number>();

    for (const photo of photos) {
      originalBytes += photo.fileSize;
      thumbnailBytes += photo.thumbSize;
      if (photo.categoryIds.length === 0) {
        uncategorizedCount++;
        uncategorizedBytes += photo.fileSize;
      } else {
        for (const cid of photo.categoryIds) {
          bytesByCat.set(cid, (bytesByCat.get(cid) ?? 0) + photo.fileSize);
          countByCat.set(cid, (countByCat.get(cid) ?? 0) + 1);
        }
      }
    }

    const categoryBreakdown = categories
      .map((cat) => {
        const bytes = bytesByCat.get(cat.id) ?? 0;
        const count = countByCat.get(cat.id) ?? 0;
        return {
          categoryId: cat.id,
          name: cat.name,
          count,
          bytes,
          percentage: originalBytes > 0 ? (bytes / originalBytes) * 100 : 0,
          accent: cat.accent,
        };
      })
      .sort((a, b) => b.bytes - a.bytes);

    return {
      totalPhotos: photos.length,
      totalCategories: categories.length,
      originalBytes,
      thumbnailBytes,
      totalVaultBytes: originalBytes + thumbnailBytes,
      uncategorizedCount,
      uncategorizedBytes,
      quotaBytes: quota.quota,
      usageBytes: quota.usage,
      isPersisted: quota.persisted,
      categoryBreakdown,
    };
  }, [photos, categories, quota]);

  const activeCategory = useMemo(
    () => (activeCategoryId ? categories.find((c) => c.id === activeCategoryId) ?? null : null),
    [categories, activeCategoryId]
  );

  // Sync viewer photos array if photos change (rename/caption/category/delete)
  const viewerPhotos = useMemo(() => {
    if (!viewerState) return null;
    const byId = new Map(photos.map((p) => [p.id, p]));
    return viewerState.photos.map((p) => byId.get(p.id)).filter((p): p is PhotoRecord => Boolean(p));
  }, [viewerState, photos]);

  // Settings updater
  const handleUpdateSetting = useCallback(
    async <K extends keyof VaultSettings>(key: K, value: VaultSettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
      try {
        await saveSetting(key, value);
      } catch {
        notify('Could not save preference locally.');
      }
    },
    [notify]
  );

  const handleSortChange = (field: SortField, dir: SortDirection) => {
    void handleUpdateSetting('sortBy', field);
    void handleUpdateSetting('sortDir', dir);
  };

  // Open import modal with smart target category pre-selection
  const openImportModal = () => {
    if (activeTab === 'gallery' && activeCategoryId) {
      setImportTargetIds([activeCategoryId]);
    } else if (
      settings.defaultCategoryId &&
      categories.some((c) => c.id === settings.defaultCategoryId)
    ) {
      setImportTargetIds([settings.defaultCategoryId]);
    } else {
      setImportTargetIds([]);
    }
    setImportProgress(null);
    setImportModalOpen(true);
  };

  const handleImportFiles = async (fileList: FileList) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const progress: ImportProgressState = {
      active: true,
      total: files.length,
      completed: 0,
      skippedDuplicates: 0,
      failed: 0,
      currentFile: files[0].name,
      errors: [],
      duplicateNames: [],
    };
    setImportProgress({ ...progress });

    const existingHashes = new Set(photos.map((p) => p.sha256));
    const newlyAdded: PhotoRecord[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      progress.currentFile = file.name;
      setImportProgress({ ...progress });

      try {
        const res = await importSinglePhotoFile(file, importTargetIds, {
          skipExactDuplicates: settings.skipExactDuplicates,
          existingHashes,
        });
        if (res.status === 'duplicate_skipped') {
          progress.skippedDuplicates++;
          progress.duplicateNames.push(file.name);
        } else if (res.photo) {
          newlyAdded.push(res.photo);
        }
      } catch (err) {
        progress.failed++;
        const msg =
          err instanceof DOMException && err.name === 'QuotaExceededError'
            ? `Storage full while saving "${file.name}".`
            : err instanceof Error
              ? err.message
              : `Could not import "${file.name}".`;
        progress.errors.push(msg);
      }

      progress.completed = i + 1;
      setImportProgress({ ...progress });
    }

    if (newlyAdded.length > 0) {
      setPhotos((prev) => [...newlyAdded, ...prev]);
      // Request persistent storage automatically on first import
      if (!quota.persisted && photos.length === 0) {
        void requestPersistentStorage().then((granted) => {
          setQuota((prev) => ({ ...prev, persisted: granted }));
        });
      }
      await refreshQuota();
    }

    progress.active = false;
    progress.currentFile = '';
    setImportProgress({ ...progress });
  };

  // Category CRUD
  const handleSaveCategory = async (data: {
    name: string;
    description: string;
    accent: CategoryAccent;
    coverPhotoId: string | null;
  }) => {
    if (editingCategory) {
      const updated = await updateCategory({
        ...editingCategory,
        ...data,
      });
      setCategories((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      notify('Category updated.');
    } else {
      const created = await createCategory(data);
      setCategories((prev) => [created, ...prev]);
      if (importModalOpen) {
        setImportTargetIds((prev) => [...prev, created.id]);
      }
      notify(`Created "${created.name}".`);
    }
  };

  const handleQuickCreateCategory = async (name: string, accent: CategoryAccent) => {
    const created = await createCategory({ name, accent });
    setCategories((prev) => [created, ...prev]);
    return created;
  };

  const requestDeleteCategory = (category: CategoryRecord) => {
    const exclusiveCount = photos.filter(
      (p) => p.categoryIds.length === 1 && p.categoryIds[0] === category.id
    ).length;
    setConfirmState({ kind: 'deleteCategory', category, exclusiveCount });
  };

  // Move / Copy
  const handleApplyMoveCopy = async (targetCategoryIds: string[], mode: 'move' | 'copy') => {
    const idSet = new Set(moveCopyState.photoIds);
    const updatedList: PhotoRecord[] = [];
    for (const photo of photos) {
      if (!idSet.has(photo.id)) continue;
      let nextCatIds: string[];
      if (mode === 'copy') {
        nextCatIds = Array.from(new Set([...photo.categoryIds, ...targetCategoryIds]));
      } else if (moveCopyState.sourceCategoryId) {
        const stripped = photo.categoryIds.filter((c) => c !== moveCopyState.sourceCategoryId);
        nextCatIds = Array.from(new Set([...stripped, ...targetCategoryIds]));
      } else {
        nextCatIds = Array.from(new Set(targetCategoryIds));
      }
      updatedList.push({ ...photo, categoryIds: nextCatIds });
    }

    await updatePhotoRecords(updatedList);
    const updatedMap = new Map(updatedList.map((p) => [p.id, p]));
    setPhotos((prev) => prev.map((p) => updatedMap.get(p.id) ?? p));

    // If photos were moved OUT of the currently viewed category, remove them from the open viewer list
    if (
      mode === 'move' &&
      moveCopyState.sourceCategoryId &&
      !targetCategoryIds.includes(moveCopyState.sourceCategoryId) &&
      viewerState
    ) {
      const remaining = viewerState.photos.filter((p) => !idSet.has(p.id));
      if (remaining.length === 0) setViewerState(null);
      else {
        setViewerState({
          photos: remaining,
          index: Math.min(viewerState.index, remaining.length - 1),
        });
      }
    }

    notify(
      `${mode === 'move' ? 'Moved' : 'Copied'} ${formatPhotoCount(updatedList.length)}.`
    );
  };

  // Bulk download
  const handleBulkDownload = async (ids: string[]) => {
    let saved = 0;
    for (const id of ids) {
      const photo = photos.find((p) => p.id === id);
      if (!photo) continue;
      const blob = await getPhotoOriginalBlob(id);
      if (!blob) continue;
      triggerBlobDownload(blob, photo.name);
      saved++;
      if (ids.length > 1) {
        await new Promise((r) => window.setTimeout(r, 180));
      }
    }
    if (saved > 0) notify(`Downloading ${formatPhotoCount(saved)}.`);
  };

  // Update caption
  const handleUpdateCaption = async (photo: PhotoRecord, caption: string) => {
    const next = { ...photo, caption };
    await updatePhotoRecords([next]);
    setPhotos((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  };

  // Confirmed destructive actions
  const executeConfirm = async (secondaryOption = false) => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      if (confirmState.kind === 'deletePhotos') {
        if (secondaryOption && confirmState.removeFromCategoryOnly) {
          // Remove from current category only, keep photo in vault
          const cid = confirmState.removeFromCategoryOnly;
          const idSet = new Set(confirmState.ids);
          const updated: PhotoRecord[] = [];
          for (const p of photos) {
            if (!idSet.has(p.id)) continue;
            updated.push({ ...p, categoryIds: p.categoryIds.filter((x) => x !== cid) });
          }
          await updatePhotoRecords(updated);
          const map = new Map(updated.map((p) => [p.id, p]));
          setPhotos((prev) => prev.map((p) => map.get(p.id) ?? p));
          if (viewerState && activeCategoryId === cid) {
            const remaining = viewerState.photos.filter((p) => !idSet.has(p.id));
            if (remaining.length === 0) setViewerState(null);
            else {
              setViewerState({
                photos: remaining,
                index: Math.min(viewerState.index, remaining.length - 1),
              });
            }
          }
          notify(`Removed ${formatPhotoCount(updated.length)} from category.`);
        } else {
          await deletePhotosPermanently(confirmState.ids);
          invalidatePhotoUrlCache(confirmState.ids);
          const delSet = new Set(confirmState.ids);
          setPhotos((prev) => prev.filter((p) => !delSet.has(p.id)));
          setCategories((prev) =>
            prev.map((c) =>
              c.coverPhotoId && delSet.has(c.coverPhotoId) ? { ...c, coverPhotoId: null } : c
            )
          );
          if (viewerState) {
            const remaining = viewerState.photos.filter((p) => !delSet.has(p.id));
            if (remaining.length === 0) setViewerState(null);
            else {
              setViewerState({
                photos: remaining,
                index: Math.min(viewerState.index, remaining.length - 1),
              });
            }
          }
          await refreshQuota();
          notify(`Deleted ${formatPhotoCount(confirmState.ids.length)} from Folio.`);
        }
      } else if (confirmState.kind === 'deleteCategory') {
        const deleteExclusive = !secondaryOption && confirmState.exclusiveCount > 0 ? false : secondaryOption;
        const result = await deleteCategory(confirmState.category.id, {
          deleteExclusivePhotos: deleteExclusive,
        });
        const delSet = new Set(result.deletedPhotoIds);
        if (delSet.size > 0) invalidatePhotoUrlCache(result.deletedPhotoIds);
        const updMap = new Map(result.updatedPhotos.map((p) => [p.id, p]));

        setCategories((prev) => prev.filter((c) => c.id !== result.removedCategoryId));
        setPhotos((prev) =>
          prev.filter((p) => !delSet.has(p.id)).map((p) => updMap.get(p.id) ?? p)
        );
        if (activeCategoryId === result.removedCategoryId) {
          setActiveCategoryId(null);
          setActiveTab('categories');
        }
        if (settings.defaultCategoryId === result.removedCategoryId) {
          void handleUpdateSetting('defaultCategoryId', null);
        }
        await refreshQuota();
        notify(
          deleteExclusive
            ? `Deleted "${confirmState.category.name}" and ${formatPhotoCount(delSet.size)}.`
            : `Deleted category "${confirmState.category.name}". Photos remain in All Photos.`
        );
      } else if (confirmState.kind === 'clearVault') {
        await clearEntireVault();
        invalidatePhotoUrlCache();
        setPhotos([]);
        setCategories([]);
        setActiveCategoryId(null);
        setUncategorizedOnly(false);
        setViewerState(null);
        await handleUpdateSetting('defaultCategoryId', null);
        await refreshQuota();
        notify('Folio vault cleared. Original device photos were not affected.');
      }
      setConfirmState(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setConfirmBusy(false);
    }
  };

  // Export metadata JSON backup
  const handleExportMetadata = () => {
    const payload = {
      app: 'Folio',
      exportedAt: new Date().toISOString(),
      categories,
      photos,
      note: 'Binary photo originals remain stored permanently inside IndexedDB on your device.',
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, `folio-index-${new Date().toISOString().slice(0, 10)}.json`);
    notify('Library index exported.');
  };

  const handleRequestPersist = async () => {
    const granted = await requestPersistentStorage();
    await refreshQuota();
    notify(
      granted
        ? 'Persistent storage enabled.'
        : 'Browser kept standard storage mode (install as an app for stronger persistence).'
    );
  };

  const navItems: Array<{ id: ActiveTab; label: string; Icon: typeof Images }> = [
    { id: 'gallery', label: 'Gallery', Icon: Images },
    { id: 'categories', label: 'Categories', Icon: FolderKanban },
    { id: 'settings', label: 'Settings', Icon: Settings },
  ];

  const handleTabSelect = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === 'gallery') {
      setActiveCategoryId(null);
      setUncategorizedOnly(false);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const editingCategoryPhotos = useMemo(
    () =>
      editingCategory
        ? photos.filter((p) => p.categoryIds.includes(editingCategory.id))
        : [],
    [editingCategory, photos]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111113] dark:bg-[#0A0A0B] dark:text-[#F4F4F5] transition-colors">
      {/* Top Bar (3-zone contract on desktop, compact 48px bar on mobile) */}
      <header className="sticky top-0 z-30 h-12 md:h-16 pt-safe bg-[#FAFAFA]/90 dark:bg-[#0A0A0B]/90 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div className="mx-auto max-w-7xl h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => handleTabSelect('categories')}
            className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0"
          >
            Folio
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium" aria-label="Main navigation">
            {navItems.map(({ id, label }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleTabSelect(id)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'text-zinc-900 dark:text-zinc-100 border-blue-600'
                      : 'text-zinc-500 dark:text-zinc-400 border-transparent hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {!isOnline && (
              <span className="md:hidden inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
                <WifiOff className="h-3.5 w-3.5" />
                Offline
              </span>
            )}
            <button
              type="button"
              onClick={openImportModal}
              className="hidden md:inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <ImagePlus className="h-4 w-4" />
              Import Photos
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-28 md:pb-12">
        {booting ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-zinc-500 dark:text-zinc-400">
            <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
            <p className="text-sm">Opening local vault…</p>
          </div>
        ) : bootError ? (
          <div className="max-w-md mx-auto my-16 rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#141417] p-6 text-center space-y-3">
            <h1 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Storage unavailable
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{bootError}</p>
            <button
              type="button"
              onClick={() => void hydrate()}
              className="min-h-[42px] px-5 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
            >
              Retry
            </button>
          </div>
        ) : activeTab === 'categories' ? (
          <CategoriesView
            categories={categories}
            photos={photos}
            stats={stats}
            exactDuplicateCount={exactDuplicateCount}
            onOpenAllPhotos={() => {
              setActiveCategoryId(null);
              setUncategorizedOnly(false);
              setActiveTab('gallery');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            onOpenUncategorized={() => {
              setActiveCategoryId(null);
              setUncategorizedOnly(true);
              setActiveTab('gallery');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            onOpenCategory={(catId) => {
              setActiveCategoryId(catId);
              setUncategorizedOnly(false);
              setActiveTab('gallery');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            onCreateCategory={() => {
              setEditingCategory(null);
              setCategoryModalOpen(true);
            }}
            onEditCategory={(cat) => {
              setEditingCategory(cat);
              setCategoryModalOpen(true);
            }}
            onDeleteCategory={requestDeleteCategory}
            onOpenImport={openImportModal}
            onOpenDuplicates={() => setDuplicatesOpen(true)}
          />
        ) : activeTab === 'gallery' ? (
          <GalleryView
            photos={photos}
            allPhotosCount={photos.length}
            categories={categories}
            activeCategory={activeCategory}
            uncategorizedOnly={uncategorizedOnly}
            sortBy={settings.sortBy}
            sortDir={settings.sortDir}
            gridDensity={settings.gridDensity}
            exactDuplicateCount={exactDuplicateCount}
            onSortChange={handleSortChange}
            onBackToCategories={() => {
              setActiveCategoryId(null);
              setUncategorizedOnly(false);
              setActiveTab('categories');
            }}
            onEditActiveCategory={() => {
              if (activeCategory) {
                setEditingCategory(activeCategory);
                setCategoryModalOpen(true);
              }
            }}
            onDeleteActiveCategory={() => {
              if (activeCategory) requestDeleteCategory(activeCategory);
            }}
            onOpenViewer={(orderedPhotos, index) => setViewerState({ photos: orderedPhotos, index })}
            onOpenImport={openImportModal}
            onOpenDuplicates={() => setDuplicatesOpen(true)}
            onBulkMoveCopy={(ids, mode) =>
              setMoveCopyState({
                open: true,
                mode,
                photoIds: ids,
                sourceCategoryId: activeCategoryId,
              })
            }
            onBulkDownload={(ids) => void handleBulkDownload(ids)}
            onBulkDelete={(ids) =>
              setConfirmState({
                kind: 'deletePhotos',
                ids,
                label: formatPhotoCount(ids.length),
                removeFromCategoryOnly: activeCategoryId,
              })
            }
            onSelectModeChange={setGallerySelectMode}
          />
        ) : (
          <SettingsView
            settings={settings}
            categories={categories}
            stats={stats}
            exactDuplicateCount={exactDuplicateCount}
            isOnline={isOnline}
            onUpdateSetting={handleUpdateSetting}
            onRequestPersist={handleRequestPersist}
            onOpenDuplicates={() => setDuplicatesOpen(true)}
            onExportMetadata={handleExportMetadata}
            onRequestClearVault={() => setConfirmState({ kind: 'clearVault' })}
          />
        )}
      </main>

      {/* Mobile Floating Import Button (hidden in Settings and during Gallery multi-select) */}
      {!booting && !bootError && activeTab !== 'settings' && !(activeTab === 'gallery' && gallerySelectMode) && (
        <button
          type="button"
          onClick={openImportModal}
          aria-label="Import photos"
          className="md:hidden fixed right-4 bottom-[calc(70px+env(safe-area-inset-bottom,0px))] z-20 h-14 w-14 rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/25 flex items-center justify-center hover:bg-blue-700 active:scale-95 transition-transform"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      {/* Mobile Fixed Bottom Navigation (compact 56px height) */}
      <nav
        aria-label="Bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 pb-safe bg-[#FAFAFA]/92 dark:bg-[#0A0A0B]/92 backdrop-blur-md border-t border-zinc-200/80 dark:border-zinc-800/80"
      >
        <div className="grid grid-cols-3 h-14 items-center">
          {navItems.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleTabSelect(id)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[10px] font-medium tracking-tight">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Overlays (layered: base sheets z-50 < MoveCopyModal z-[60] < CategoryModal z-[65] < ConfirmDialog z-[70] < Toast z-[80]) */}
      {viewerState && viewerPhotos && viewerPhotos.length > 0 && (
        <PhotoViewer
          photos={viewerPhotos}
          activeIndex={Math.min(viewerState.index, viewerPhotos.length - 1)}
          categories={categories}
          suspendShortcuts={moveCopyState.open || categoryModalOpen || Boolean(confirmState)}
          onIndexChange={(nextIndex) =>
            setViewerState((prev) => (prev ? { ...prev, index: nextIndex } : null))
          }
          onClose={() => setViewerState(null)}
          onMoveCopy={(photo, mode) =>
            setMoveCopyState({
              open: true,
              mode,
              photoIds: [photo.id],
              sourceCategoryId: activeCategoryId,
            })
          }
          onRequestDelete={(photo) =>
            setConfirmState({
              kind: 'deletePhotos',
              ids: [photo.id],
              label: `"${photo.name}"`,
              removeFromCategoryOnly: activeCategoryId,
            })
          }
          onUpdateCaption={handleUpdateCaption}
          onNotify={notify}
        />
      )}

      <ImportModal
        open={importModalOpen}
        categories={categories}
        selectedCategoryIds={importTargetIds}
        suspendEscape={categoryModalOpen}
        onToggleCategory={(id) =>
          setImportTargetIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
          )
        }
        onQuickCreateCategory={() => {
          setEditingCategory(null);
          setCategoryModalOpen(true);
        }}
        onFilesPicked={(files) => void handleImportFiles(files)}
        progress={importProgress}
        onDismissProgress={() => setImportProgress(null)}
        onClose={() => setImportModalOpen(false)}
      />

      <DuplicatesSheet
        open={duplicatesOpen}
        photos={photos}
        categories={categories}
        suspendEscape={Boolean(confirmState)}
        onClose={() => setDuplicatesOpen(false)}
        onInspectPhoto={(photo) => {
          setDuplicatesOpen(false);
          const idx = photos.findIndex((p) => p.id === photo.id);
          if (idx >= 0) setViewerState({ photos, index: idx });
        }}
        onRequestDeleteIds={(ids, summary) => {
          setConfirmState({ kind: 'deletePhotos', ids, label: summary });
        }}
      />

      <MoveCopyModal
        open={moveCopyState.open}
        mode={moveCopyState.mode}
        photoCount={moveCopyState.photoIds.length}
        categories={categories}
        photoCountsByCategory={photoCountsByCategory}
        sourceCategoryId={moveCopyState.sourceCategoryId}
        onClose={() => setMoveCopyState((prev) => ({ ...prev, open: false }))}
        onConfirm={handleApplyMoveCopy}
        onQuickCreateCategory={handleQuickCreateCategory}
      />

      <CategoryModal
        open={categoryModalOpen}
        editingCategory={editingCategory}
        categoryPhotos={editingCategoryPhotos}
        onClose={() => setCategoryModalOpen(false)}
        onSave={handleSaveCategory}
      />

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmState?.kind === 'deletePhotos'}
        title={
          confirmState?.kind === 'deletePhotos'
            ? `Delete ${confirmState.label}?`
            : ''
        }
        description={
          confirmState?.kind === 'deletePhotos' && confirmState.removeFromCategoryOnly
            ? 'You can delete permanently from Folio or only remove from the current category.'
            : 'This removes the stored copy from Folio permanently and frees local space.'
        }
        note="Your original photos in the device gallery will not be affected."
        confirmLabel="Delete from Folio"
        secondaryLabel={
          confirmState?.kind === 'deletePhotos' && confirmState.removeFromCategoryOnly
            ? 'Remove from Category Only'
            : undefined
        }
        onConfirm={() => void executeConfirm(false)}
        onSecondary={() => void executeConfirm(true)}
        onCancel={() => setConfirmState(null)}
        busy={confirmBusy}
      />

      <ConfirmDialog
        open={confirmState?.kind === 'deleteCategory'}
        title={
          confirmState?.kind === 'deleteCategory'
            ? `Delete "${confirmState.category.name}"?`
            : ''
        }
        description={
          confirmState?.kind === 'deleteCategory' && confirmState.exclusiveCount > 0
            ? `${formatPhotoCount(confirmState.exclusiveCount)} only belong to this category. Choose whether to keep them in All Photos or delete them from Folio.`
            : 'This removes the category folder. All photos inside will remain safely in All Photos.'
        }
        note="Your original photos in the device gallery will not be affected."
        confirmLabel="Delete Category Only"
        secondaryLabel={
          confirmState?.kind === 'deleteCategory' && confirmState.exclusiveCount > 0
            ? `Delete Category & ${formatPhotoCount(confirmState.exclusiveCount)}`
            : undefined
        }
        onConfirm={() => void executeConfirm(false)}
        onSecondary={() => void executeConfirm(true)}
        onCancel={() => setConfirmState(null)}
        destructive={confirmState?.kind === 'deleteCategory' && confirmState.exclusiveCount === 0}
        busy={confirmBusy}
      />

      <ConfirmDialog
        open={confirmState?.kind === 'clearVault'}
        title="Clear all Folio vault data?"
        description="This permanently removes every imported photo copy and category stored inside Folio on this device."
        note="Your original photos in the device gallery will never be deleted or modified."
        confirmLabel="Clear Everything"
        onConfirm={() => void executeConfirm(false)}
        onCancel={() => setConfirmState(null)}
        busy={confirmBusy}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 bottom-[calc(72px+env(safe-area-inset-bottom,0px))] md:bottom-6 z-[80] max-w-[90vw] rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 px-4 py-2.5 text-sm font-medium shadow-lg animate-fade-scale text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
