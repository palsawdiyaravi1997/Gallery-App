import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { CategoryAccent, CategoryRecord, PhotoRecord } from '../types/vault';
import { VaultImage } from './VaultImage';

const ACCENT_OPTIONS: Array<{ id: CategoryAccent; label: string; swatch: string }> = [
  { id: 'cobalt', label: 'Cobalt', swatch: 'bg-blue-600' },
  { id: 'slate', label: 'Slate', swatch: 'bg-zinc-600' },
  { id: 'emerald', label: 'Forest', swatch: 'bg-emerald-600' },
  { id: 'amber', label: 'Ochre', swatch: 'bg-amber-600' },
  { id: 'rose', label: 'Crimson', swatch: 'bg-rose-600' },
  { id: 'indigo', label: 'Indigo', swatch: 'bg-indigo-600' },
];

interface CategoryModalProps {
  open: boolean;
  editingCategory: CategoryRecord | null;
  categoryPhotos: PhotoRecord[];
  onClose: () => void;
  onSave: (data: {
    name: string;
    description: string;
    accent: CategoryAccent;
    coverPhotoId: string | null;
  }) => Promise<void>;
}

export function CategoryModal({
  open,
  editingCategory,
  categoryPhotos,
  onClose,
  onSave,
}: CategoryModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [accent, setAccent] = useState<CategoryAccent>('cobalt');
  const [coverPhotoId, setCoverPhotoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingCategory) {
      setName(editingCategory.name);
      setDescription(editingCategory.description);
      setAccent(editingCategory.accent);
      setCoverPhotoId(editingCategory.coverPhotoId);
    } else {
      setName('');
      setDescription('');
      setAccent('cobalt');
      setCoverPhotoId(null);
    }
    setError(null);
    setSaving(false);
  }, [open, editingCategory]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a category name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        name: trimmed,
        description: description.trim(),
        accent,
        coverPhotoId,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save category.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-modal-title"
      onClick={() => !saving && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 shadow-xl animate-sheet-up sm:animate-fade-scale overflow-hidden"
      >
        <div className="pt-3 sm:hidden">
          <div className="mx-auto h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <h2 id="category-modal-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {editingCategory ? 'Edit Category' : 'New Category'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:text-zinc-200 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-5">
          <div>
            <label htmlFor="category-name" className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5">
              Name
            </label>
            <input
              id="category-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Travel, Receipts, Family"
              autoFocus
              maxLength={60}
              className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="category-desc" className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5">
              Description <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <textarea
              id="category-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add a short note about what belongs here"
              rows={2}
              maxLength={180}
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 resize-none"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-2">
              Color accent
            </span>
            <div className="flex items-center gap-2.5 flex-wrap">
              {ACCENT_OPTIONS.map((opt) => {
                const active = accent === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAccent(opt.id)}
                    aria-label={opt.label}
                    aria-pressed={active}
                    className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-transform active:scale-95 ${opt.swatch} ${
                      active ? 'ring-2 ring-offset-2 ring-blue-600 dark:ring-offset-[#141417]' : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    {active && <Check className="h-4 w-4 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>

          {editingCategory && categoryPhotos.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Cover photo
                </span>
                {coverPhotoId && (
                  <button
                    type="button"
                    onClick={() => setCoverPhotoId(null)}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Use latest photo
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-2 max-h-40 overflow-y-auto pr-1">
                {categoryPhotos.slice(0, 24).map((photo) => {
                  const selected = coverPhotoId === photo.id;
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => setCoverPhotoId(photo.id)}
                      className={`relative aspect-square rounded-lg overflow-hidden border-2 transition-colors ${
                        selected ? 'border-blue-600' : 'border-transparent'
                      }`}
                    >
                      <VaultImage photoId={photo.id} alt={photo.name} className="w-full h-full object-cover" />
                      {selected && (
                        <div className="absolute inset-0 bg-blue-600/25 flex items-center justify-center">
                          <span className="h-6 w-6 rounded-full bg-blue-600 text-white flex items-center justify-center shadow">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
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
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-xl px-5 py-2 text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {saving ? 'Saving…' : editingCategory ? 'Save Changes' : 'Create Category'}
          </button>
        </div>
      </form>
    </div>
  );
}
