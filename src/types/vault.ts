export interface PhotoExif {
  make?: string;
  model?: string;
  lens?: string;
  software?: string;
  dateTimeOriginal?: string;
  exposureTime?: string;
  fNumber?: string;
  iso?: number;
  focalLength?: string;
  orientation?: number;
  colorSpace?: string;
  gps?: {
    lat: number;
    lng: number;
  };
}

export interface PhotoRecord {
  id: string;
  name: string;
  mimeType: string;
  fileSize: number;
  thumbSize: number;
  width: number;
  height: number;
  sha256: string;
  dhash: string | null;
  takenAt: number;
  importedAt: number;
  categoryIds: string[];
  caption: string;
  exif: PhotoExif;
}

export interface CategoryRecord {
  id: string;
  name: string;
  description: string;
  coverPhotoId: string | null;
  accent: CategoryAccent;
  createdAt: number;
  updatedAt: number;
}

export type CategoryAccent = 'cobalt' | 'slate' | 'emerald' | 'amber' | 'rose' | 'indigo';

export type ThemeMode = 'light' | 'dark' | 'system';
export type SortField = 'importedAt' | 'takenAt' | 'name' | 'fileSize';
export type SortDirection = 'desc' | 'asc';
export type GridDensity = 'compact' | 'balanced' | 'spacious';

export interface VaultSettings {
  theme: ThemeMode;
  sortBy: SortField;
  sortDir: SortDirection;
  gridDensity: GridDensity;
  skipExactDuplicates: boolean;
  defaultCategoryId: string | null;
}

export const DEFAULT_SETTINGS: VaultSettings = {
  theme: 'system',
  sortBy: 'importedAt',
  sortDir: 'desc',
  gridDensity: 'balanced',
  skipExactDuplicates: false,
  defaultCategoryId: null,
};

export type ActiveTab = 'categories' | 'gallery' | 'settings';

export interface StorageStats {
  totalPhotos: number;
  totalCategories: number;
  originalBytes: number;
  thumbnailBytes: number;
  totalVaultBytes: number;
  uncategorizedCount: number;
  uncategorizedBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
  isPersisted: boolean;
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    count: number;
    bytes: number;
    percentage: number;
    accent: CategoryAccent;
  }>;
}

export interface ImportProgressState {
  active: boolean;
  total: number;
  completed: number;
  skippedDuplicates: number;
  failed: number;
  currentFile: string;
  errors: string[];
  duplicateNames: string[];
}

export interface DuplicateGroup {
  id: string;
  kind: 'exact' | 'similar';
  key: string;
  photos: PhotoRecord[];
  reclaimableBytes: number;
}
