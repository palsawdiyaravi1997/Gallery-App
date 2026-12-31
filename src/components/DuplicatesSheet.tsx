import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Trash2, X } from 'lucide-react';
import type { CategoryRecord, PhotoRecord } from '../types/vault';
import { detectDuplicates } from '../lib/media';
import { formatBytes, formatDateShort, formatPhotoCount } from '../lib/format';
import { VaultImage } from './VaultImage';

interface DuplicatesSheetProps {
  open: boolean;
  photos: PhotoRecord[];
  categories: CategoryRecord[];
  suspendEscape?: boolean;
  onClose: () => void;
  onInspectPhoto: (photo: PhotoRecord) => void;
  onRequestDeleteIds: (ids: string[], summary: string) => void;
}

export function DuplicatesSheet({
  open,
  photos,
  categories,
  suspendEscape = false,
  onClose,
  onInspectPhoto,
  onRequestDeleteIds,
}: DuplicatesSheetProps) {
  const [threshold, setThreshold] = useState(6);
  const [tab, setTab] = useState<'exact' | 'similar'>('exact');

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const { exactGroups, similarGroups } = useMemo(
    () => (open ? detectDuplicates(photos, threshold) : { exactGroups: [], similarGroups: [] }),
    [open, photos, threshold]
  );

  useEffect(() => {
    if (!open || suspendEscape) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, suspendEscape, onClose]);

  if (!open) return null;

  const groups = tab === 'exact' ? exactGroups : similarGroups;
  const totalReclaimable = groups.reduce((s, g) => s + g.reclaimableBytes, 0);
  const totalExtras = groups.reduce((s, g) => s + Math.max(0, g.photos.length - 1), 0);

  const handleCleanAll = () => {
    const idsToDelete: string[] = [];
    for (const group of groups) {
      // Keep the first item (oldest exact copy or highest-resolution similar copy)
      for (const p of group.photos.slice(1)) {
        idsToDelete.push(p.id);
      }
    }
    if (idsToDelete.length === 0) return;
    onRequestDeleteIds(
      idsToDelete,
      `${formatPhotoCount(idsToDelete.length)} (${formatBytes(totalReclaimable)} reclaimed)`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duplicates-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 shadow-xl animate-sheet-up sm:animate-fade-scale overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-3 sm:hidden">
          <div className="mx-auto h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <div>
            <h2 id="duplicates-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Duplicate Finder
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
              {exactGroups.length} exact {exactGroups.length === 1 ? 'group' : 'groups'} · {similarGroups.length} visually similar
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close duplicate finder"
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="px-6 pt-4 space-y-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setTab('exact')}
              className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap tabular-nums ${
                tab === 'exact'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Exact Matches ({exactGroups.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('similar')}
              className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap tabular-nums ${
                tab === 'similar'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Similar Photos ({similarGroups.length})
            </button>
          </div>

          {tab === 'similar' && (
            <div className="flex items-center justify-between gap-4 text-xs text-zinc-600 dark:text-zinc-400 px-1">
              <label htmlFor="similarity-slider" className="whitespace-nowrap">
                Match strictness
              </label>
              <input
                id="similarity-slider"
                type="range"
                min={2}
                max={12}
                step={1}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="flex-1 max-w-[200px] accent-blue-600"
              />
              <span className="font-mono-data w-16 text-right">
                {threshold <= 4 ? 'Strict' : threshold <= 8 ? 'Balanced' : 'Loose'}
              </span>
            </div>
          )}
        </div>

        <div className="overflow-y-auto px-6 py-4 space-y-5 flex-1">
          {groups.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="h-9 w-9 mx-auto text-emerald-600 dark:text-emerald-400" />
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                No {tab === 'exact' ? 'exact duplicates' : 'similar photo groups'} found
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto">
                {tab === 'exact'
                  ? 'Every photo in your local vault has a unique SHA-256 fingerprint.'
                  : 'Try loosening match strictness to detect cropped or lightly edited copies.'}
              </p>
            </div>
          ) : (
            groups.map((group, idx) => (
              <section
                key={group.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Group {idx + 1} · {formatPhotoCount(group.photos.length)}
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      Up to {formatBytes(group.reclaimableBytes)} reclaimable
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onRequestDeleteIds(
                        group.photos.slice(1).map((p) => p.id),
                        `${formatPhotoCount(group.photos.length - 1)} from Group ${idx + 1}`
                      )
                    }
                    className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
                  >
                    Keep first, remove {group.photos.length - 1}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {group.photos.map((photo, pIdx) => {
                    const catNames = photo.categoryIds
                      .map((id) => categoryMap.get(id))
                      .filter(Boolean)
                      .join(', ');
                    return (
                      <div key={photo.id} className="space-y-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => onInspectPhoto(photo)}
                          className={`relative block w-full aspect-square rounded-xl overflow-hidden border-2 ${
                            pIdx === 0
                              ? 'border-blue-600'
                              : 'border-zinc-200 dark:border-zinc-800'
                          }`}
                        >
                          <VaultImage
                            photoId={photo.id}
                            alt={photo.name}
                            className="w-full h-full object-cover"
                          />
                          {pIdx === 0 && (
                            <span className="absolute bottom-1.5 left-1.5 bg-blue-600 text-white text-[10px] font-medium px-1.5 py-0.5 rounded">
                              Keep
                            </span>
                          )}
                        </button>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {photo.name}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-data truncate">
                            {formatBytes(photo.fileSize)}
                            {photo.width > 0 ? ` · ${photo.width}×${photo.height}` : ''}
                          </p>
                          <p className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
                            {formatDateShort(photo.takenAt)}
                            {catNames ? ` · ${catNames}` : ''}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        {totalExtras > 0 && (
          <div className="px-6 py-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
              {formatPhotoCount(totalExtras)} extra · {formatBytes(totalReclaimable)}
            </div>
            <button
              type="button"
              onClick={handleCleanAll}
              className="min-h-[42px] px-4 rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              Remove Extras
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
