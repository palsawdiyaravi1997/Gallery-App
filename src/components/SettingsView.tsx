import {
  CopyCheck,
  Database,
  Download,
  HardDrive,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  CategoryAccent,
  CategoryRecord,
  GridDensity,
  StorageStats,
  ThemeMode,
  VaultSettings,
} from '../types/vault';
import { formatBytes, formatPhotoCount } from '../lib/format';
import { PWAInstallButton } from './PWAInstallButton';

const BAR_COLORS: Record<CategoryAccent, string> = {
  cobalt: 'bg-blue-600',
  slate: 'bg-zinc-500',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  indigo: 'bg-indigo-500',
};

interface SettingsViewProps {
  settings: VaultSettings;
  categories: CategoryRecord[];
  stats: StorageStats;
  exactDuplicateCount: number;
  isOnline: boolean;
  onUpdateSetting: <K extends keyof VaultSettings>(key: K, value: VaultSettings[K]) => Promise<void>;
  onRequestPersist: () => Promise<void>;
  onOpenDuplicates: () => void;
  onExportMetadata: () => void;
  onRequestClearVault: () => void;
}

export function SettingsView({
  settings,
  categories,
  stats,
  exactDuplicateCount,
  isOnline,
  onUpdateSetting,
  onRequestPersist,
  onOpenDuplicates,
  onExportMetadata,
  onRequestClearVault,
}: SettingsViewProps) {
  const quotaPct =
    stats.quotaBytes && stats.quotaBytes > 0
      ? Math.min(100, ((stats.usageBytes ?? stats.totalVaultBytes) / stats.quotaBytes) * 100)
      : 0;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Settings
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Preferences, local storage breakdown, and offline app controls.
        </p>
      </div>

      {/* Appearance & Layout */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 space-y-5">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Appearance &amp; Grid
        </h2>

        <div className="space-y-2">
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">Theme</span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900">
            {(
              [
                { id: 'light', label: 'Light', Icon: Sun },
                { id: 'dark', label: 'Dark', Icon: Moon },
                { id: 'system', label: 'System', Icon: Monitor },
              ] as Array<{ id: ThemeMode; label: string; Icon: typeof Sun }>
            ).map(({ id, label, Icon }) => {
              const active = settings.theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void onUpdateSetting('theme', id)}
                  aria-pressed={active}
                  className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">Photo grid density</span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900">
            {(
              [
                { id: 'compact', label: 'Compact' },
                { id: 'balanced', label: 'Balanced' },
                { id: 'spacious', label: 'Spacious' },
              ] as Array<{ id: GridDensity; label: string }>
            ).map(({ id, label }) => {
              const active = settings.gridDensity === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void onUpdateSetting('gridDensity', id)}
                  aria-pressed={active}
                  className={`min-h-[42px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Import Preferences */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 space-y-5">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Import Preferences
        </h2>

        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Skip exact duplicates on import
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Compare SHA-256 fingerprints before storing new copies.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.skipExactDuplicates}
            onClick={() =>
              void onUpdateSetting('skipExactDuplicates', !settings.skipExactDuplicates)
            }
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              settings.skipExactDuplicates ? 'bg-blue-600' : 'bg-zinc-300 dark:bg-zinc-700'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                settings.skipExactDuplicates ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <label
              htmlFor="default-category-select"
              className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
            >
              Default import category
            </label>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Pre-selected when importing from the Library or Gallery.
            </p>
          </div>
          <select
            id="default-category-select"
            value={settings.defaultCategoryId ?? ''}
            onChange={(e) =>
              void onUpdateSetting('defaultCategoryId', e.target.value || null)
            }
            className="min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          >
            <option value="">None (All Photos)</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Storage Usage & Category Breakdown */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-4.5 w-4.5 text-zinc-500 dark:text-zinc-400" />
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Local Storage Usage
            </h2>
          </div>
          <span className="font-mono-data text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {formatBytes(stats.totalVaultBytes)}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-4 pt-1">
          <div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Photos</p>
            <p className="mt-0.5 text-lg font-semibold font-mono-data text-zinc-900 dark:text-zinc-100">
              {stats.totalPhotos}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Originals</p>
            <p className="mt-0.5 text-lg font-semibold font-mono-data text-zinc-900 dark:text-zinc-100">
              {formatBytes(stats.originalBytes)}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Thumbnails</p>
            <p className="mt-0.5 text-lg font-semibold font-mono-data text-zinc-900 dark:text-zinc-100">
              {formatBytes(stats.thumbnailBytes)}
            </p>
          </div>
        </div>

        {stats.quotaBytes !== null && (
          <div className="space-y-1.5">
            <div className="h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{ width: `${Math.max(stats.totalVaultBytes > 0 ? 1 : 0, quotaPct)}%` }}
              />
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {formatBytes(stats.usageBytes ?? stats.totalVaultBytes)} of {formatBytes(stats.quotaBytes)} browser storage available
            </p>
          </div>
        )}

        {/* Persistence status */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex items-start gap-2.5">
            <ShieldCheck
              className={`h-4.5 w-4.5 mt-0.5 shrink-0 ${
                stats.isPersisted
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-zinc-400'
              }`}
            />
            <div>
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {stats.isPersisted ? 'Persistent storage active' : 'Standard browser storage'}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {stats.isPersisted
                  ? 'Protected from automatic cleanup when device space is low.'
                  : 'Request persistent permission so the OS preserves your local photo vault.'}
              </p>
            </div>
          </div>
          {!stats.isPersisted && (
            <button
              type="button"
              onClick={() => void onRequestPersist()}
              className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              Protect Storage
            </button>
          )}
        </div>

        {/* Category breakdown */}
        {(stats.categoryBreakdown.length > 0 || stats.uncategorizedCount > 0) && (
          <div className="space-y-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
            <h3 className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              By category
            </h3>
            <div className="space-y-3">
              {stats.categoryBreakdown.map((item) => (
                <div key={item.categoryId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                      {item.name}
                    </span>
                    <span className="text-zinc-500 dark:text-zinc-400 font-mono-data shrink-0">
                      {formatPhotoCount(item.count)} · {formatBytes(item.bytes)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${BAR_COLORS[item.accent]}`}
                      style={{ width: `${Math.max(item.count > 0 ? 2 : 0, item.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
              {stats.uncategorizedCount > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-zinc-600 dark:text-zinc-400">
                      Uncategorized
                    </span>
                    <span className="text-zinc-500 dark:text-zinc-400 font-mono-data shrink-0">
                      {formatPhotoCount(stats.uncategorizedCount)} · {formatBytes(stats.uncategorizedBytes)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-zinc-400 dark:bg-zinc-600"
                      style={{
                        width: `${
                          stats.originalBytes > 0
                            ? Math.max(2, (stats.uncategorizedBytes / stats.originalBytes) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Maintenance Tools */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] divide-y divide-zinc-100 dark:divide-zinc-800 overflow-hidden">
        <button
          type="button"
          onClick={onOpenDuplicates}
          className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <CopyCheck className="h-4.5 w-4.5 text-zinc-500 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Duplicate Detection
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Scan exact SHA-256 and visually similar copies
              </p>
            </div>
          </div>
          <span className="text-xs font-mono-data text-zinc-500 dark:text-zinc-400 shrink-0">
            {exactDuplicateCount > 0 ? `${exactDuplicateCount} exact` : 'Scan'}
          </span>
        </button>

        <button
          type="button"
          onClick={onExportMetadata}
          disabled={stats.totalPhotos === 0 && stats.totalCategories === 0}
          className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors disabled:opacity-50"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Download className="h-4.5 w-4.5 text-zinc-500 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Export Library Index (JSON)
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Download categories, EXIF metadata, and SHA-256 records
              </p>
            </div>
          </div>
          <Database className="h-4 w-4 text-zinc-400 shrink-0" />
        </button>
      </section>

      {/* Install & Offline */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Offline App
          </h2>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {isOnline ? 'Online · Cached offline' : 'Offline mode active'}
          </span>
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
          All imported photos, categories, and preferences live strictly on this device in IndexedDB. No cloud account or internet connection is required.
        </p>
        <div className="pt-1">
          <PWAInstallButton />
        </div>
      </section>

      {/* Danger Zone */}
      <section className="rounded-2xl border border-red-200/80 dark:border-red-900/50 bg-white dark:bg-[#141417] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-red-700 dark:text-red-400">
            Clear Vault Storage
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Deletes all imported copies and categories from Folio. Original device photos are never affected.
          </p>
        </div>
        <button
          type="button"
          disabled={stats.totalPhotos === 0 && stats.totalCategories === 0}
          onClick={onRequestClearVault}
          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/60 px-4 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Trash2 className="h-4 w-4" />
          Clear All
        </button>
      </section>
    </div>
  );
}
