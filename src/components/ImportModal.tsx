import { useEffect, useRef } from 'react';
import { Check, FolderPlus, HardDriveDownload, ImagePlus, X } from 'lucide-react';
import type { CategoryRecord, ImportProgressState } from '../types/vault';
import { formatPhotoCount } from '../lib/format';

interface ImportModalProps {
  open: boolean;
  categories: CategoryRecord[];
  selectedCategoryIds: string[];
  suspendEscape?: boolean;
  onToggleCategory: (id: string) => void;
  onQuickCreateCategory: () => void;
  onFilesPicked: (files: FileList) => void;
  progress: ImportProgressState | null;
  onDismissProgress: () => void;
  onClose: () => void;
}

export function ImportModal({
  open,
  categories,
  selectedCategoryIds,
  suspendEscape = false,
  onToggleCategory,
  onQuickCreateCategory,
  onFilesPicked,
  progress,
  onDismissProgress,
  onClose,
}: ImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isImporting = Boolean(progress?.active);
  const isFinished = Boolean(progress && !progress.active && progress.total > 0);
  const percent =
    progress && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  useEffect(() => {
    if (!open || isImporting || suspendEscape) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFinished) onDismissProgress();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isImporting, isFinished, suspendEscape, onDismissProgress, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={() => {
        if (isImporting) return;
        if (isFinished) onDismissProgress();
        onClose();
      }}
    >
      <div
        className="w-full sm:max-w-md max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 shadow-xl animate-sheet-up sm:animate-fade-scale overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-3 sm:hidden">
          <div className="mx-auto h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <h2 id="import-modal-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Import Photos
          </h2>
          {!isImporting && (
            <button
              type="button"
              onClick={() => {
                if (isFinished) onDismissProgress();
                onClose();
              }}
              aria-label="Close"
              className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:text-zinc-200 dark:hover:bg-zinc-800 transition-colors"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          )}
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-5">
          {isImporting && progress ? (
            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-zinc-900 dark:text-zinc-100">
                  Saving original copies…
                </span>
                <span className="font-mono-data text-zinc-500 dark:text-zinc-400">
                  {progress.completed} / {progress.total}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {progress.currentFile}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Preserving full resolution, color profile, and EXIF metadata inside local persistent storage.
              </p>
            </div>
          ) : isFinished && progress ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-4 space-y-1.5">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Import complete
                </p>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 tabular-nums">
                  {formatPhotoCount(progress.total - progress.failed - progress.skippedDuplicates)} saved permanently
                  {progress.skippedDuplicates > 0
                    ? ` · ${progress.skippedDuplicates} exact duplicate${progress.skippedDuplicates === 1 ? '' : 's'} skipped`
                    : ''}
                  {progress.failed > 0 ? ` · ${progress.failed} failed` : ''}
                </p>
              </div>

              {progress.errors.length > 0 && (
                <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/30 p-3.5 space-y-1">
                  <p className="text-xs font-medium text-red-700 dark:text-red-300">
                    Issues encountered
                  </p>
                  <ul className="text-xs text-red-600 dark:text-red-400 space-y-1 list-disc list-inside max-h-28 overflow-y-auto">
                    {progress.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  onDismissProgress();
                  onClose();
                }}
                className="min-h-[44px] w-full rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
              >
                Done
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-3 text-sm text-zinc-600 dark:text-zinc-400">
                <HardDriveDownload className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
                <p className="leading-relaxed">
                  Every selected photo is copied at original quality into local device storage. Deleting originals from your device gallery later will not affect Folio.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    Add to categories <span className="font-normal text-zinc-400">(optional)</span>
                  </span>
                  <button
                    type="button"
                    onClick={onQuickCreateCategory}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    New
                  </button>
                </div>

                {categories.length === 0 ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-3.5">
                    Photos will be saved to All Photos. You can create categories now or organize them anytime.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-800">
                    {categories.map((cat) => {
                      const active = selectedCategoryIds.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => onToggleCategory(cat.id)}
                          className={`w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between text-left transition-colors ${
                            active
                              ? 'bg-blue-50/70 dark:bg-blue-950/35'
                              : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/60'
                          }`}
                        >
                          <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate pr-3">
                            {cat.name}
                          </span>
                          <span
                            className={`h-5 w-5 shrink-0 rounded-md border flex items-center justify-center transition-colors ${
                              active
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'border-zinc-300 dark:border-zinc-600'
                            }`}
                          >
                            {active && <Check className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const files = e.target.files;
                  if (files && files.length > 0) {
                    onFilesPicked(files);
                  }
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[48px] w-full rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
              >
                <ImagePlus className="h-4.5 w-4.5" />
                Choose Photos from Device
              </button>
            </>
          )}
        </div>
        {!isImporting && !isFinished && <div className="pb-[env(safe-area-inset-bottom)]" />}
      </div>
    </div>
  );
}
