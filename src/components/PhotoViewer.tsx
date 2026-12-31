import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FolderInput,
  Info,
  Share2,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CategoryRecord, PhotoRecord } from '../types/vault';
import { getPhotoOriginalBlob } from '../lib/db';
import {
  formatBytes,
  formatDateFull,
  formatGps,
  formatMegapixels,
  formatMimeLabel,
} from '../lib/format';
import { triggerBlobDownload } from '../lib/media';
import { useOriginalPhotoUrl, useThumbnailUrl } from '../hooks/usePhotoUrl';

interface PhotoViewerProps {
  photos: PhotoRecord[];
  activeIndex: number;
  categories: CategoryRecord[];
  suspendShortcuts?: boolean;
  onIndexChange: (nextIndex: number) => void;
  onClose: () => void;
  onMoveCopy: (photo: PhotoRecord, mode: 'move' | 'copy') => void;
  onRequestDelete: (photo: PhotoRecord) => void;
  onUpdateCaption: (photo: PhotoRecord, caption: string) => Promise<void>;
  onNotify: (message: string) => void;
}

export function PhotoViewer({
  photos,
  activeIndex,
  categories,
  suspendShortcuts = false,
  onIndexChange,
  onClose,
  onMoveCopy,
  onRequestDelete,
  onUpdateCaption,
  onNotify,
}: PhotoViewerProps) {
  const photo = photos[activeIndex] ?? null;
  const { url: origUrl, loading: origLoading } = useOriginalPhotoUrl(photo?.id);
  const { url: thumbUrl } = useThumbnailUrl(photo?.id);
  const displayUrl = origUrl ?? thumbUrl;

  const [showChrome, setShowChrome] = useState(true);
  const [showInfo, setShowInfo] = useState(false);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [captionDraft, setCaptionDraft] = useState('');
  const [savingCaption, setSavingCaption] = useState(false);
  const [hashCopied, setHashCopied] = useState(false);

  // Touch & pointer gesture refs
  const stageRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
    moved: boolean;
    time: number;
  } | null>(null);
  const lastTapRef = useRef<number>(0);

  // Reset zoom/pan when changing photos
  useEffect(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
    setSwipeOffset(0);
    setCaptionDraft(photo?.caption ?? '');
    setHashCopied(false);
  }, [photo?.id, photo?.caption]);

  const goPrev = useCallback(() => {
    if (activeIndex > 0) onIndexChange(activeIndex - 1);
  }, [activeIndex, onIndexChange]);

  const goNext = useCallback(() => {
    if (activeIndex < photos.length - 1) onIndexChange(activeIndex + 1);
  }, [activeIndex, photos.length, onIndexChange]);

  // Keyboard shortcuts
  useEffect(() => {
    if (suspendShortcuts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (showInfo) setShowInfo(false);
        else onClose();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      } else if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key.toLowerCase() === 'i') {
        setShowInfo((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [suspendShortcuts, showInfo, onClose, goPrev, goNext]);

  // Lock body scroll while viewer is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  if (!photo) return null;

  const getDistance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(b.x - a.x, b.y - a.y);

  const clampPan = (x: number, y: number, targetScale: number) => {
    const el = stageRef.current;
    if (!el || targetScale <= 1) return { x: 0, y: 0 };
    const maxX = (el.clientWidth * (targetScale - 1)) / 2;
    const maxY = (el.clientHeight * (targetScale - 1)) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchStartRef.current = { dist: getDistance(pts[0], pts[1]), scale };
      dragStartRef.current = null;
      setIsDragging(true);
      setSwipeOffset(0);
    } else if (pointersRef.current.size === 1) {
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: pan.x,
        panY: pan.y,
        moved: false,
        time: Date.now(),
      };
      setIsDragging(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = getDistance(pts[0], pts[1]);
      if (pinchStartRef.current.dist > 0) {
        const nextScale = Math.max(
          1,
          Math.min(4, pinchStartRef.current.scale * (dist / pinchStartRef.current.dist))
        );
        setScale(nextScale);
        setPan((prev) => clampPan(prev.x, prev.y, nextScale));
      }
      return;
    }

    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) > 8) start.moved = true;

    if (scale > 1.02) {
      setPan(clampPan(start.panX + dx, start.panY + dy, scale));
    } else {
      // Horizontal swipe preview with gentle resistance at edges
      const atStart = activeIndex === 0 && dx > 0;
      const atEnd = activeIndex === photos.length - 1 && dx < 0;
      setSwipeOffset(atStart || atEnd ? dx * 0.25 : dx);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);

    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    const start = dragStartRef.current;
    if (pointersRef.current.size === 0) {
      setIsDragging(false);

      if (start && !start.moved) {
        const now = Date.now();
        if (now - lastTapRef.current < 280) {
          // Double tap toggles zoom
          if (scale > 1.05) {
            setScale(1);
            setPan({ x: 0, y: 0 });
          } else {
            setScale(2.5);
          }
          lastTapRef.current = 0;
        } else {
          lastTapRef.current = now;
          window.setTimeout(() => {
            if (lastTapRef.current === now) {
              setShowChrome((v) => !v);
            }
          }, 290);
        }
      } else if (start && scale <= 1.02) {
        const dx = e.clientX - start.x;
        const elapsed = Math.max(1, Date.now() - start.time);
        const velocity = Math.abs(dx) / elapsed;
        if (Math.abs(dx) > 70 || (Math.abs(dx) > 36 && velocity > 0.4)) {
          if (dx < 0 && activeIndex < photos.length - 1) goNext();
          else if (dx > 0 && activeIndex > 0) goPrev();
        }
        setSwipeOffset(0);
      }

      dragStartRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (showInfo) return;
    const delta = -e.deltaY * 0.0025;
    const nextScale = Math.max(1, Math.min(4, scale + delta));
    setScale(nextScale);
    if (nextScale <= 1.01) setPan({ x: 0, y: 0 });
    else setPan((prev) => clampPan(prev.x, prev.y, nextScale));
  };

  const handleDownload = async () => {
    const blob = await getPhotoOriginalBlob(photo.id);
    if (!blob) {
      onNotify('Original photo data could not be loaded.');
      return;
    }
    triggerBlobDownload(blob, photo.name);
    onNotify('Downloading original quality copy.');
  };

  const handleShare = async () => {
    const blob = await getPhotoOriginalBlob(photo.id);
    if (!blob) {
      onNotify('Original photo data could not be loaded.');
      return;
    }
    const file = new File([blob], photo.name, { type: blob.type || photo.mimeType });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: photo.name,
        });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: photo.name });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
    }
    triggerBlobDownload(blob, photo.name);
    onNotify('Share sheet unavailable — original file downloaded instead.');
  };

  const handleCaptionSave = async () => {
    if (captionDraft.trim() === photo.caption.trim()) return;
    setSavingCaption(true);
    try {
      await onUpdateCaption(photo, captionDraft.trim());
      onNotify('Caption saved.');
    } finally {
      setSavingCaption(false);
    }
  };

  const handleCopySha = async () => {
    try {
      await navigator.clipboard.writeText(photo.sha256);
      setHashCopied(true);
      window.setTimeout(() => setHashCopied(false), 1800);
    } catch {
      onNotify('Clipboard access was denied.');
    }
  };

  const assignedCategories = categories.filter((c) => photo.categoryIds.includes(c.id));
  const exif = photo.exif;
  const hasExif = Boolean(
    exif.make ||
      exif.model ||
      exif.lens ||
      exif.fNumber ||
      exif.exposureTime ||
      exif.iso ||
      exif.focalLength ||
      exif.colorSpace ||
      exif.software ||
      exif.gps
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050505] text-white flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`Photo viewer: ${photo.name}`}
    >
      {/* Top Bar */}
      <div
        className={`absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-3 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 bg-gradient-to-b from-black/80 via-black/45 to-transparent transition-opacity duration-200 ${
          showChrome ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/15 active:bg-white/25 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="text-sm font-medium truncate max-w-[52vw] sm:max-w-md">
              {photo.name}
            </div>
            <div className="text-xs text-white/65 tabular-nums">
              {activeIndex + 1} / {photos.length}
              {photo.width > 0 && photo.height > 0 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {photo.width} × {photo.height}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (scale > 1.05) {
                setScale(1);
                setPan({ x: 0, y: 0 });
              } else {
                setScale(2);
              }
            }}
            aria-label={scale > 1.05 ? 'Zoom out' : 'Zoom in'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/15 transition-colors"
          >
            {scale > 1.05 ? <ZoomOut className="h-5 w-5" /> : <ZoomIn className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            aria-label="Photo information"
            aria-pressed={showInfo}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full transition-colors ${
              showInfo ? 'bg-blue-600 text-white' : 'hover:bg-white/15'
            }`}
          >
            <Info className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 overflow-hidden touch-none flex items-center justify-center"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      >
        {displayUrl ? (
          <img
            src={displayUrl}
            alt={photo.name}
            draggable={false}
            referrerPolicy="no-referrer"
            style={{
              transform: `translate3d(${pan.x + swipeOffset}px, ${pan.y}px, 0) scale(${scale})`,
              transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            className="max-h-full max-w-full object-contain will-change-transform pointer-events-none"
          />
        ) : (
          <div className="text-sm text-white/60">
            {origLoading ? 'Loading original image…' : 'Unable to preview this image format.'}
          </div>
        )}

        {/* Desktop Prev / Next Arrows */}
        {showChrome && activeIndex > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label="Previous photo"
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/80 backdrop-blur-xs transition-colors"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
        {showChrome && activeIndex < photos.length - 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            aria-label="Next photo"
            className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/80 backdrop-blur-xs transition-colors"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div
        className={`absolute bottom-0 left-0 right-0 z-20 px-4 pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/85 via-black/55 to-transparent transition-opacity duration-200 ${
          showChrome ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="mx-auto max-w-md grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => void handleShare()}
            className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl hover:bg-white/10 transition-colors"
          >
            <Share2 className="h-5 w-5" />
            <span className="text-[11px] text-white/85">Share</span>
          </button>
          <button
            type="button"
            onClick={() => onMoveCopy(photo, 'move')}
            className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl hover:bg-white/10 transition-colors"
          >
            <FolderInput className="h-5 w-5" />
            <span className="text-[11px] text-white/85">Organize</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownload()}
            className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl hover:bg-white/10 transition-colors"
          >
            <Download className="h-5 w-5" />
            <span className="text-[11px] text-white/85">Save Copy</span>
          </button>
          <button
            type="button"
            onClick={() => onRequestDelete(photo)}
            className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl text-red-400 hover:bg-red-500/15 transition-colors"
          >
            <Trash2 className="h-5 w-5" />
            <span className="text-[11px]">Delete</span>
          </button>
        </div>
      </div>

      {/* Info Drawer / Side Panel */}
      {showInfo && (
        <div
          className="fixed inset-0 z-30 flex items-end sm:items-stretch sm:justify-end bg-black/50 backdrop-blur-xs"
          onClick={() => setShowInfo(false)}
        >
          <aside
            className="w-full sm:w-96 max-h-[82vh] sm:max-h-none rounded-t-3xl sm:rounded-none bg-white dark:bg-[#141417] text-zinc-900 dark:text-zinc-100 flex flex-col overflow-hidden animate-sheet-up sm:animate-fade-scale border-t sm:border-t-0 sm:border-l border-zinc-200 dark:border-zinc-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-3 sm:hidden">
              <div className="mx-auto h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            </div>

            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="text-base font-semibold">Photo Details</h3>
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                aria-label="Close details"
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-4 space-y-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] select-text">
              {/* Editable caption */}
              <div>
                <label htmlFor="photo-caption-input" className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Note
                </label>
                <textarea
                  id="photo-caption-input"
                  value={captionDraft}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  onBlur={() => void handleCaptionSave()}
                  placeholder="Add a caption or note…"
                  rows={2}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 resize-none"
                />
                {savingCaption && (
                  <p className="text-[11px] text-zinc-400 mt-1">Saving…</p>
                )}
              </div>

              {/* File specs */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-medium text-zinc-500 dark:text-zinc-400">File</h4>
                <dl className="divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400">Name</dt>
                    <dd className="font-medium text-right break-all">{photo.name}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400">Format</dt>
                    <dd className="font-mono-data">{formatMimeLabel(photo.mimeType, photo.name)}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400">Resolution</dt>
                    <dd className="font-mono-data text-right">
                      {photo.width > 0 && photo.height > 0
                        ? `${photo.width} × ${photo.height} (${formatMegapixels(photo.width, photo.height)})`
                        : 'Original preserved'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400">Size</dt>
                    <dd className="font-mono-data">{formatBytes(photo.fileSize)}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400">Taken</dt>
                    <dd className="text-right tabular-nums">{formatDateFull(photo.takenAt)}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400">Imported</dt>
                    <dd className="text-right tabular-nums">{formatDateFull(photo.importedAt)}</dd>
                  </div>
                  <div className="flex justify-between items-center gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400">SHA-256</dt>
                    <dd className="flex items-center gap-1.5 font-mono-data text-xs">
                      <span>{photo.sha256.slice(0, 12)}…</span>
                      <button
                        type="button"
                        onClick={() => void handleCopySha()}
                        aria-label="Copy SHA-256 fingerprint"
                        className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500"
                      >
                        {hashCopied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Categories */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Categories</h4>
                  <button
                    type="button"
                    onClick={() => {
                      setShowInfo(false);
                      onMoveCopy(photo, 'copy');
                    }}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Manage
                  </button>
                </div>
                <p className="text-sm text-zinc-800 dark:text-zinc-200">
                  {assignedCategories.length > 0
                    ? assignedCategories.map((c) => c.name).join(' · ')
                    : 'Uncategorized'}
                </p>
              </div>

              {/* EXIF Camera metadata */}
              {hasExif && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Camera &amp; EXIF</h4>
                  <dl className="divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
                    {(exif.make || exif.model) && (
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-zinc-500 dark:text-zinc-400">Camera</dt>
                        <dd className="text-right font-medium">
                          {[exif.make, exif.model].filter(Boolean).join(' ')}
                        </dd>
                      </div>
                    )}
                    {exif.lens && (
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-zinc-500 dark:text-zinc-400">Lens</dt>
                        <dd className="text-right">{exif.lens}</dd>
                      </div>
                    )}
                    {(exif.focalLength || exif.fNumber || exif.exposureTime || exif.iso) && (
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-zinc-500 dark:text-zinc-400">Exposure</dt>
                        <dd className="font-mono-data text-right text-xs">
                          {[
                            exif.focalLength,
                            exif.fNumber,
                            exif.exposureTime,
                            exif.iso ? `ISO ${exif.iso}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </dd>
                      </div>
                    )}
                    {exif.colorSpace && (
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-zinc-500 dark:text-zinc-400">Color Space</dt>
                        <dd className="text-right">{exif.colorSpace}</dd>
                      </div>
                    )}
                    {exif.software && (
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-zinc-500 dark:text-zinc-400">Software</dt>
                        <dd className="text-right">{exif.software}</dd>
                      </div>
                    )}
                    {exif.gps && (
                      <div className="flex justify-between gap-4 py-2">
                        <dt className="text-zinc-500 dark:text-zinc-400">Location</dt>
                        <dd className="font-mono-data text-xs text-right">
                          {formatGps(exif.gps.lat, exif.gps.lng)}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>
              )}

              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed pt-2 border-t border-zinc-100 dark:border-zinc-800">
                Stored as an independent copy in local device storage. Deleting this photo removes it from Folio only — your original device gallery is untouched.
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
