import { useEffect, useState } from 'react';
import { Check, FolderPlus, X } from 'lucide-react';
import type { CategoryAccent, CategoryRecord } from '../types/vault';
import { formatPhotoCount } from '../lib/format';

interface MoveCopyModalProps {
  open: boolean;
  mode: 'move' | 'copy';
  photoCount: number;
  categories: CategoryRecord[];
  photoCountsByCategory: Map<string, number>;
  sourceCategoryId: string | null;
  onClose: () => void;
  onConfirm: (targetCategoryIds: string[], mode: 'move' | 'copy') => Promise<void>;
  onQuickCreateCategory: (name: string, accent: CategoryAccent) => Promise<CategoryRecord>;
}

export function MoveCopyModal({
  open,
  mode: initialMode,
  photoCount,
  categories,
  photoCountsByCategory,
  sourceCategoryId,
  onClose,
  onConfirm,
  onQuickCreateCategory,
}: MoveCopyModalProps) {
  const [mode, setMode] = useState<'move' | 'copy'>(initialMode);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [newCatName, setNewCatName] = useState('');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setSelectedIds(new Set());
    setNewCatName('');
    setError(null);
    setSaving(false);
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleQuickCreate = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    setCreating(true);
    setError(null);
    try {
      const created = await onQuickCreateCategory(trimmed, 'cobalt');
      setSelectedIds((prev) => new Set(prev).add(created.id));
      setNewCatName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create category.');
    } finally {
      setCreating(false);
    }
  };

  const handleApply = async () => {
    if (selectedIds.size === 0) {
      setError('Select at least one destination category.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onConfirm(Array.from(selectedIds), mode);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setSaving(false);
    }
  };

  const availableCategories =
    mode === 'move' && sourceCategoryId
      ? categories.filter((c) => c.id !== sourceCategoryId)
      : categories;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="movecopy-modal-title"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full sm:max-w-md max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 shadow-xl animate-sheet-up sm:animate-fade-scale overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-3 sm:hidden">
          <div className="mx-auto h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <div>
            <h2 id="movecopy-modal-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {mode === 'move' ? 'Move' : 'Copy'} {formatPhotoCount(photoCount)}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {mode === 'move'
                ? sourceCategoryId
                  ? 'Removes from the current category and places in selected.'
                  : 'Replaces current categories with your selection.'
                : 'Adds selected categories while keeping existing placements.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:text-zinc-200 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => {
                setMode('move');
                setSelectedIds(new Set());
              }}
              className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'move'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Move
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('copy');
                setSelectedIds(new Set());
              }}
              className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'copy'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Copy
            </button>
          </div>
        </div>

        <div className="px-6 py-4 overflow-y-auto space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleQuickCreate();
                }
              }}
              placeholder="Create new category…"
              className="flex-1 min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
            <button
              type="button"
              disabled={!newCatName.trim() || creating}
              onClick={() => void handleQuickCreate()}
              className="min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap"
            >
              <FolderPlus className="h-4 w-4" />
              Add
            </button>
          </div>

          {availableCategories.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No destination categories yet. Create one above.
            </p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
              {availableCategories.map((cat) => {
                const selected = selectedIds.has(cat.id);
                const count = photoCountsByCategory.get(cat.id) ?? 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleId(cat.id)}
                    className={`w-full min-h-[52px] px-4 py-3 flex items-center justify-between text-left transition-colors ${
                      selected
                        ? 'bg-blue-50/70 dark:bg-blue-950/35'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/60'
                    }`}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {cat.name}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {formatPhotoCount(count)}
                      </div>
                    </div>
                    <span
                      className={`h-5 w-5 shrink-0 rounded-md border flex items-center justify-center transition-colors ${
                        selected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-zinc-300 dark:border-zinc-600'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-end gap-2.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleApply()}
            disabled={saving || selectedIds.size === 0}
            className="min-h-[44px] rounded-xl px-5 py-2 text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {saving ? 'Applying…' : mode === 'move' ? 'Move Here' : 'Copy Here'}
          </button>
        </div>
      </div>
    </div>
  );
}
