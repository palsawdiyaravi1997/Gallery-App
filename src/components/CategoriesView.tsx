import {
  CopyCheck,
  FolderPlus,
  ImagePlus,
  Images,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CategoryAccent, CategoryRecord, PhotoRecord, StorageStats } from '../types/vault';
import { formatBytes, formatPhotoCount } from '../lib/format';
import { VaultImage } from './VaultImage';

const ACCENT_BG: Record<CategoryAccent, string> = {
  cobalt: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  slate: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  indigo: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
};

interface CategoriesViewProps {
  categories: CategoryRecord[];
  photos: PhotoRecord[];
  stats: StorageStats;
  exactDuplicateCount: number;
  onOpenAllPhotos: () => void;
  onOpenUncategorized: () => void;
  onOpenCategory: (categoryId: string) => void;
  onCreateCategory: () => void;
  onEditCategory: (category: CategoryRecord) => void;
  onDeleteCategory: (category: CategoryRecord) => void;
  onOpenImport: () => void;
  onOpenDuplicates: () => void;
}

export function CategoriesView({
  categories,
  photos,
  stats,
  exactDuplicateCount,
  onOpenAllPhotos,
  onOpenUncategorized,
  onOpenCategory,
  onCreateCategory,
  onEditCategory,
  onDeleteCategory,
  onOpenImport,
  onOpenDuplicates,
}: CategoriesViewProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuId]);

  const latestPhoto = photos.length
    ? [...photos].sort((a, b) => b.importedAt - a.importedAt)[0]
    : null;

  const getCategoryMeta = (cat: CategoryRecord) => {
    const items = photos.filter((p) => p.categoryIds.includes(cat.id));
    const bytes = items.reduce((sum, p) => sum + p.fileSize, 0);
    const cover =
      (cat.coverPhotoId && items.find((p) => p.id === cat.coverPhotoId)) ||
      (items.length > 0 ? [...items].sort((a, b) => b.importedAt - a.importedAt)[0] : null);
    return { count: items.length, bytes, cover };
  };

  const uncategorizedPhotos = photos.filter((p) => p.categoryIds.length === 0);
  const uncategorizedCover =
    uncategorizedPhotos.length > 0
      ? [...uncategorizedPhotos].sort((a, b) => b.importedAt - a.importedAt)[0]
      : null;

  const isEmpty = photos.length === 0 && categories.length === 0;

  return (
    <div className="space-y-8">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Library
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400 tabular-nums">
            {formatPhotoCount(stats.totalPhotos)}
            <span className="mx-1.5" aria-hidden="true">·</span>
            {stats.totalCategories} {stats.totalCategories === 1 ? 'category' : 'categories'}
            <span className="mx-1.5" aria-hidden="true">·</span>
            {formatBytes(stats.totalVaultBytes)} stored locally
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {photos.length > 1 && (
            <button
              type="button"
              onClick={onOpenDuplicates}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] px-3.5 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800/80 transition-colors whitespace-nowrap"
            >
              <CopyCheck className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
              Duplicates
              {exactDuplicateCount > 0 && (
                <span className="font-mono-data text-xs text-blue-600 dark:text-blue-400">
                  ({exactDuplicateCount})
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onCreateCategory}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] px-3.5 text-sm font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/80 transition-colors whitespace-nowrap"
          >
            <FolderPlus className="h-4 w-4" />
            New Category
          </button>
        </div>
      </div>

      {isEmpty ? (
        <div className="rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] px-6 py-14 sm:py-20 text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
            <Images className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 text-balance">
            Your private offline photo library
          </h2>
          <p className="mt-2.5 text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
            Import photos from your device gallery to save permanent, original-quality copies locally and organize them into custom categories. Everything works offline.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenImport}
              className="min-h-[46px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              <ImagePlus className="h-4.5 w-4.5" />
              Import Photos
            </button>
            <button
              type="button"
              onClick={onCreateCategory}
              className="min-h-[46px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-700 px-6 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <FolderPlus className="h-4.5 w-4.5" />
              Create Category
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Quick access row */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={onOpenAllPhotos}
              className="group relative flex items-center gap-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-3.5 text-left hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
            >
              <div className="h-16 w-16 shrink-0 rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center">
                {latestPhoto ? (
                  <VaultImage
                    photoId={latestPhoto.id}
                    alt="All photos cover"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                ) : (
                  <Images className="h-6 w-6 text-zinc-400" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  All Photos
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                  {formatPhotoCount(stats.totalPhotos)} · {formatBytes(stats.originalBytes)}
                </p>
              </div>
            </button>

            {stats.uncategorizedCount > 0 && (
              <button
                type="button"
                onClick={onOpenUncategorized}
                className="group relative flex items-center gap-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-3.5 text-left hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
              >
                <div className="h-16 w-16 shrink-0 rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center">
                  {uncategorizedCover ? (
                    <VaultImage
                      photoId={uncategorizedCover.id}
                      alt="Uncategorized cover"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                  ) : (
                    <Images className="h-6 w-6 text-zinc-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    Uncategorized
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                    {formatPhotoCount(stats.uncategorizedCount)} · {formatBytes(stats.uncategorizedBytes)}
                  </p>
                </div>
              </button>
            )}
          </section>

          {/* Categories Grid */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Categories
              </h2>
              {categories.length > 0 && (
                <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {categories.length} {categories.length === 1 ? 'folder' : 'folders'}
                </span>
              )}
            </div>

            {categories.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 px-6 py-10 text-center">
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Create custom categories to group trips, documents, family photos, and projects.
                </p>
                <button
                  type="button"
                  onClick={onCreateCategory}
                  className="mt-4 min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-4 text-sm font-medium text-white dark:text-zinc-900 hover:opacity-90 transition-opacity"
                >
                  <FolderPlus className="h-4 w-4" />
                  Create Category
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                {categories.map((cat) => {
                  const { count, bytes, cover } = getCategoryMeta(cat);
                  const menuOpen = openMenuId === cat.id;
                  return (
                    <article
                      key={cat.id}
                      className={`group relative flex flex-col rounded-2xl bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 overflow-visible hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors ${
                        menuOpen ? 'z-30' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenCategory(cat.id)}
                        className="relative aspect-[4/3] w-full overflow-hidden rounded-t-2xl bg-zinc-100 dark:bg-zinc-900 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        {cover ? (
                          <>
                            <VaultImage
                              photoId={cover.id}
                              alt={`${cat.name} cover`}
                              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                            />
                            <div
                              className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent pointer-events-none"
                              aria-hidden="true"
                            />
                          </>
                        ) : (
                          <div
                            className={`h-full w-full flex items-center justify-center ${ACCENT_BG[cat.accent]}`}
                          >
                            <span className="font-display text-3xl font-bold tracking-tight opacity-70">
                              {cat.name.slice(0, 2).toUpperCase()}
                            </span>
                          </div>
                        )}
                      </button>

                      {/* Options trigger */}
                      <div className="absolute top-2 right-2 z-10">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(menuOpen ? null : cat.id);
                          }}
                          aria-label={`Options for ${cat.name}`}
                          aria-expanded={menuOpen}
                          className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full transition-colors ${
                            cover
                              ? 'bg-black/45 text-white hover:bg-black/70 backdrop-blur-xs'
                              : 'bg-white/80 dark:bg-zinc-900/80 text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-zinc-800'
                          }`}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>

                        {menuOpen && (
                          <div
                            className="absolute right-0 mt-1.5 w-40 rounded-xl bg-white dark:bg-[#1C1C21] border border-zinc-200 dark:border-zinc-700 shadow-lg py-1 z-40"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                onEditCategory(cat);
                              }}
                              className="w-full min-h-[40px] px-3.5 py-2 flex items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                            >
                              <Pencil className="h-3.5 w-3.5 text-zinc-500" />
                              Edit / Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                onDeleteCategory(cat);
                              }}
                              className="w-full min-h-[40px] px-3.5 py-2 flex items-center gap-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenCategory(cat.id)}
                        className="p-3.5 text-left min-w-0 flex-1"
                      >
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {cat.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums truncate">
                          {formatPhotoCount(count)}
                          {bytes > 0 && (
                            <>
                              <span className="mx-1" aria-hidden="true">·</span>
                              {formatBytes(bytes)}
                            </>
                          )}
                        </p>
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
