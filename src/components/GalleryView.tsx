import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  Check,
  CheckSquare,
  Copy,
  CopyCheck,
  Download,
  FolderInput,
  ImagePlus,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CategoryRecord,
  GridDensity,
  PhotoRecord,
  SortDirection,
  SortField,
} from '../types/vault';
import { formatBytes, formatMonthHeading, formatPhotoCount } from '../lib/format';
import { VaultImage } from './VaultImage';

interface GalleryViewProps {
  photos: PhotoRecord[];
  allPhotosCount: number;
  categories: CategoryRecord[];
  activeCategory: CategoryRecord | null;
  uncategorizedOnly: boolean;
  sortBy: SortField;
  sortDir: SortDirection;
  gridDensity: GridDensity;
  exactDuplicateCount: number;
  onSortChange: (field: SortField, dir: SortDirection) => void;
  onBackToCategories: () => void;
  onEditActiveCategory: () => void;
  onDeleteActiveCategory: () => void;
  onOpenViewer: (orderedPhotos: PhotoRecord[], index: number) => void;
  onOpenImport: () => void;
  onOpenDuplicates: () => void;
  onBulkMoveCopy: (ids: string[], mode: 'move' | 'copy') => void;
  onBulkDownload: (ids: string[]) => void;
  onBulkDelete: (ids: string[]) => void;
  onSelectModeChange?: (active: boolean) => void;
}

const DENSITY_CLASS: Record<GridDensity, string> = {
  compact: 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-1.5 sm:gap-2',
  balanced: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3',
  spacious: 'grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4',
};

const SORT_LABELS: Record<SortField, string> = {
  importedAt: 'Date Imported',
  takenAt: 'Date Taken',
  name: 'Name',
  fileSize: 'File Size',
};

export function GalleryView({
  photos,
  allPhotosCount,
  categories,
  activeCategory,
  uncategorizedOnly,
  sortBy,
  sortDir,
  gridDensity,
  exactDuplicateCount,
  onSortChange,
  onBackToCategories,
  onEditActiveCategory,
  onDeleteActiveCategory,
  onOpenViewer,
  onOpenImport,
  onOpenDuplicates,
  onBulkMoveCopy,
  onBulkDownload,
  onBulkDelete,
  onSelectModeChange,
}: GalleryViewProps) {
  const [query, setQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  // Reset transient state when switching categories / All Photos / Uncategorized
  useEffect(() => {
    setQuery('');
    setSelectMode(false);
    setSelectedIds(new Set());
    setSortMenuOpen(false);
  }, [activeCategory?.id, uncategorizedOnly]);

  // Report multi-select mode so mobile floating import button stays out of the way
  useEffect(() => {
    onSelectModeChange?.(selectMode);
    return () => onSelectModeChange?.(false);
  }, [selectMode, onSelectModeChange]);

  // Dismiss sort dropdown on Escape
  useEffect(() => {
    if (!sortMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSortMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sortMenuOpen]);

  const categoryNameMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  // Filter + search + sort
  const visiblePhotos = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = photos.filter((photo) => {
      if (activeCategory && !photo.categoryIds.includes(activeCategory.id)) return false;
      if (uncategorizedOnly && photo.categoryIds.length > 0) return false;
      if (!q) return true;
      const catNames = photo.categoryIds
        .map((id) => categoryNameMap.get(id) ?? '')
        .join(' ')
        .toLowerCase();
      const camera = `${photo.exif.make ?? ''} ${photo.exif.model ?? ''}`.toLowerCase();
      const dateStr = formatMonthHeading(photo.takenAt).toLowerCase();
      return (
        photo.name.toLowerCase().includes(q) ||
        photo.caption.toLowerCase().includes(q) ||
        photo.mimeType.toLowerCase().includes(q) ||
        catNames.includes(q) ||
        camera.includes(q) ||
        dateStr.includes(q)
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name, undefined, { numeric: true });
      else if (sortBy === 'fileSize') cmp = a.fileSize - b.fileSize;
      else if (sortBy === 'takenAt') cmp = a.takenAt - b.takenAt;
      else cmp = a.importedAt - b.importedAt;
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [photos, activeCategory, uncategorizedOnly, query, categoryNameMap, sortBy, sortDir]);

  // Group by month when sorting by date
  const groupedSections = useMemo(() => {
    if (sortBy !== 'importedAt' && sortBy !== 'takenAt') {
      return [{ label: null as string | null, items: visiblePhotos, startIndex: 0 }];
    }
    const sections: Array<{ label: string | null; items: PhotoRecord[]; startIndex: number }> = [];
    let currentLabel: string | null = null;
    visiblePhotos.forEach((photo, idx) => {
      const label = formatMonthHeading(sortBy === 'takenAt' ? photo.takenAt : photo.importedAt);
      if (label !== currentLabel) {
        currentLabel = label;
        sections.push({ label, items: [photo], startIndex: idx });
      } else {
        sections[sections.length - 1].items.push(photo);
      }
    });
    return sections;
  }, [visiblePhotos, sortBy]);

  const scopeBytes = useMemo(
    () => visiblePhotos.reduce((sum, p) => sum + p.fileSize, 0),
    [visiblePhotos]
  );

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = visiblePhotos.length > 0 && selectedIds.size === visiblePhotos.length;

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visiblePhotos.map((p) => p.id)));
    }
  };

  const handlePointerDownTile = (id: string) => {
    longPressTriggeredRef.current = false;
    if (selectMode) return;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setSelectMode(true);
      setSelectedIds(new Set([id]));
    }, 450);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTileClick = (photo: PhotoRecord, flatIndex: number) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (selectMode) {
      toggleSelect(photo.id);
    } else {
      onOpenViewer(visiblePhotos, flatIndex);
    }
  };

  const title = activeCategory
    ? activeCategory.name
    : uncategorizedOnly
      ? 'Uncategorized'
      : 'Gallery';

  const selectedArray = Array.from(selectedIds);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3">
        {(activeCategory || uncategorizedOnly) && (
          <button
            type="button"
            onClick={() => {
              exitSelectMode();
              onBackToCategories();
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 w-fit"
          >
            <ArrowLeft className="h-4 w-4" />
            All Categories
          </button>
        )}

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
              {title}
            </h1>
            {activeCategory?.description && (
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                {activeCategory.description}
              </p>
            )}
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {formatPhotoCount(visiblePhotos.length)}
              {scopeBytes > 0 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {formatBytes(scopeBytes)}
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeCategory && !selectMode && (
              <>
                <button
                  type="button"
                  onClick={onEditActiveCategory}
                  aria-label="Edit category"
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onDeleteActiveCategory}
                  aria-label="Delete category"
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}

            {visiblePhotos.length > 0 && (
              <button
                type="button"
                onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
                className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  selectMode
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                {selectMode ? (
                  <>Done</>
                ) : (
                  <>
                    <CheckSquare className="h-4 w-4" />
                    Select
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Search & Sort Toolbar */}
      {allPhotosCount > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[190px]">
            <Search
              className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, camera, note, category…"
              className="w-full min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] pl-10 pr-9 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Sort dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setSortMenuOpen((v) => !v)}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] px-3.5 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              <ArrowDownUp className="h-4 w-4 text-zinc-500" />
              <span className="hidden sm:inline">{SORT_LABELS[sortBy]}</span>
            </button>

            {sortMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setSortMenuOpen(false)} />
                <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-white dark:bg-[#1C1C21] border border-zinc-200 dark:border-zinc-700 shadow-lg py-1.5 z-40">
                  {(['importedAt', 'takenAt', 'name', 'fileSize'] as SortField[]).map((field) => {
                    const active = sortBy === field;
                    return (
                      <button
                        key={field}
                        type="button"
                        onClick={() => {
                          const nextDir =
                            active ? (sortDir === 'desc' ? 'asc' : 'desc') : field === 'name' ? 'asc' : 'desc';
                          onSortChange(field, nextDir);
                          setSortMenuOpen(false);
                        }}
                        className={`w-full min-h-[40px] px-3.5 py-2 flex items-center justify-between text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800 ${
                          active
                            ? 'font-medium text-blue-600 dark:text-blue-400'
                            : 'text-zinc-700 dark:text-zinc-200'
                        }`}
                      >
                        <span>{SORT_LABELS[field]}</span>
                        {active && (
                          <span className="text-xs text-zinc-400">
                            {sortDir === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenDuplicates}
            aria-label="Find duplicates"
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] px-3 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap"
          >
            <CopyCheck className="h-4 w-4 text-zinc-500" />
            <span className="hidden md:inline">Duplicates</span>
            {exactDuplicateCount > 0 && (
              <span className="font-mono-data text-xs text-blue-600 dark:text-blue-400">
                {exactDuplicateCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Select mode bar */}
      {selectMode && (
        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/60">
          <span className="text-sm font-medium text-blue-900 dark:text-blue-100 tabular-nums">
            {selectedIds.size} selected
          </span>
          <button
            type="button"
            onClick={handleToggleSelectAll}
            className="text-sm font-medium text-blue-700 dark:text-blue-300 hover:underline whitespace-nowrap"
          >
            {allSelected ? 'Deselect All' : 'Select All'}
          </button>
        </div>
      )}

      {/* Grid or Empty State */}
      {visiblePhotos.length === 0 ? (
        <div className="rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] px-6 py-16 text-center">
          <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {query
              ? 'No photos match your search'
              : activeCategory
                ? `No photos in "${activeCategory.name}" yet`
                : 'No photos saved yet'}
          </p>
          <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
            {query
              ? 'Try searching a different filename, camera model, or clearing the search box.'
              : 'Import photos from your device gallery to keep permanent, full-quality copies offline.'}
          </p>
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="mt-5 min-h-[44px] px-5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              Clear Search
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenImport}
              className="mt-5 min-h-[44px] inline-flex items-center gap-2 px-5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
            >
              <ImagePlus className="h-4 w-4" />
              Import Photos
            </button>
          )}
        </div>
      ) : (
        <div className={`space-y-6 ${selectMode && selectedIds.size > 0 ? 'pb-20' : ''}`}>
          {groupedSections.map((section, sIdx) => (
            <section key={section.label ?? `flat-${sIdx}`} className="space-y-2.5">
              {section.label && (
                <div className="flex items-baseline justify-between px-0.5">
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {section.label}
                  </h2>
                  <span className="text-xs text-zinc-400 tabular-nums">
                    {section.items.length}
                  </span>
                </div>
              )}

              <div className={`grid ${DENSITY_CLASS[gridDensity]}`}>
                {section.items.map((photo, localIdx) => {
                  const flatIndex = section.startIndex + localIdx;
                  const isSelected = selectedIds.has(photo.id);
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onPointerDown={() => handlePointerDownTile(photo.id)}
                      onPointerUp={cancelLongPress}
                      onPointerLeave={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      onClick={() => handleTileClick(photo, flatIndex)}
                      aria-label={selectMode ? `Select ${photo.name}` : `View ${photo.name}`}
                      aria-pressed={selectMode ? isSelected : undefined}
                      className={`group relative aspect-square rounded-xl overflow-hidden bg-zinc-200/70 dark:bg-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-transform ${
                        isSelected ? 'ring-2 ring-blue-600 ring-offset-2 ring-offset-[#FAFAFA] dark:ring-offset-[#0A0A0B]' : ''
                      }`}
                    >
                      <VaultImage
                        photoId={photo.id}
                        alt={photo.name}
                        className={`h-full w-full object-cover transition-transform duration-200 ${
                          isSelected ? 'scale-95' : 'group-hover:scale-[1.03]'
                        }`}
                      />

                      {selectMode && (
                        <span
                          className={`absolute top-2 right-2 h-6 w-6 rounded-full border-2 flex items-center justify-center transition-colors shadow-xs ${
                            isSelected
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'bg-black/35 border-white/90 text-transparent'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Bulk Action Bar */}
      {selectMode && selectedIds.size > 0 && (
        <div className="fixed left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:min-w-[440px] z-40 bottom-[calc(64px+env(safe-area-inset-bottom,0px))] md:bottom-6 rounded-2xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-2xl px-2 py-2 grid grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => {
              onBulkMoveCopy(selectedArray, 'move');
              exitSelectMode();
            }}
            className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl hover:bg-white/10 dark:hover:bg-black/10 transition-colors"
          >
            <FolderInput className="h-4.5 w-4.5" />
            <span className="text-[11px] font-medium">Move</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onBulkMoveCopy(selectedArray, 'copy');
              exitSelectMode();
            }}
            className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl hover:bg-white/10 dark:hover:bg-black/10 transition-colors"
          >
            <Copy className="h-4.5 w-4.5" />
            <span className="text-[11px] font-medium">Copy</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onBulkDownload(selectedArray);
              exitSelectMode();
            }}
            className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl hover:bg-white/10 dark:hover:bg-black/10 transition-colors"
          >
            <Download className="h-4.5 w-4.5" />
            <span className="text-[11px] font-medium">Save</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onBulkDelete(selectedArray);
              exitSelectMode();
            }}
            className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl text-red-400 dark:text-red-600 hover:bg-red-500/20 transition-colors"
          >
            <Trash2 className="h-4.5 w-4.5" />
            <span className="text-[11px] font-medium">Delete</span>
          </button>
        </div>
      )}
    </div>
  );
}
