import type { PhotoExif } from '../types/vault';

const TYPE_SIZES: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  7: 1, // UNDEFINED
  9: 4, // SLONG
  10: 8, // SRATIONAL
};

function readString(view: DataView, offset: number, length: number): string {
  const end = Math.min(offset + length, view.byteLength);
  let out = '';
  for (let i = offset; i < end; i++) {
    const code = view.getUint8(i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number | null {
  if (offset + 8 > view.byteLength) return null;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (den === 0) return null;
  return num / den;
}

function getTagValueOffset(
  view: DataView,
  entryOffset: number,
  tiffStart: number,
  type: number,
  count: number,
  littleEndian: boolean
): number | null {
  const unitSize = TYPE_SIZES[type] ?? 0;
  const byteCount = unitSize * count;
  if (byteCount <= 0) return null;
  if (byteCount <= 4) {
    return entryOffset + 8;
  }
  if (entryOffset + 12 > view.byteLength) return null;
  const relative = view.getUint32(entryOffset + 8, littleEndian);
  const abs = tiffStart + relative;
  if (abs < tiffStart || abs + byteCount > view.byteLength) return null;
  return abs;
}

function readIfdEntries(
  view: DataView,
  ifdOffset: number,
  tiffStart: number,
  littleEndian: boolean
): Map<number, { type: number; count: number; valueOffset: number }> {
  const map = new Map<number, { type: number; count: number; valueOffset: number }>();
  if (ifdOffset + 2 > view.byteLength) return map;
  const numEntries = view.getUint16(ifdOffset, littleEndian);
  const maxEntries = Math.min(numEntries, 256);

  for (let i = 0; i < maxEntries; i++) {
    const entryOffset = ifdOffset + 2 + i * 12;
    if (entryOffset + 12 > view.byteLength) break;
    const tag = view.getUint16(entryOffset, littleEndian);
    const type = view.getUint16(entryOffset + 2, littleEndian);
    const count = view.getUint32(entryOffset + 4, littleEndian);
    const valueOffset = getTagValueOffset(view, entryOffset, tiffStart, type, count, littleEndian);
    if (valueOffset !== null) {
      map.set(tag, { type, count, valueOffset });
    }
  }
  return map;
}

function readShortOrLong(
  view: DataView,
  entry: { type: number; count: number; valueOffset: number } | undefined,
  littleEndian: boolean
): number | null {
  if (!entry) return null;
  if (entry.type === 3 && entry.valueOffset + 2 <= view.byteLength) {
    return view.getUint16(entry.valueOffset, littleEndian);
  }
  if (entry.type === 4 && entry.valueOffset + 4 <= view.byteLength) {
    return view.getUint32(entry.valueOffset, littleEndian);
  }
  return null;
}

function formatExposureTime(seconds: number): string {
  if (seconds <= 0) return '';
  if (seconds >= 1) return `${seconds % 1 === 0 ? seconds.toFixed(0) : seconds.toFixed(1)}s`;
  const denom = Math.round(1 / seconds);
  return `1/${denom}s`;
}

function parseDmsToDecimal(
  view: DataView,
  valueOffset: number,
  littleEndian: boolean,
  ref: string
): number | null {
  const deg = readRational(view, valueOffset, littleEndian);
  const min = readRational(view, valueOffset + 8, littleEndian);
  const sec = readRational(view, valueOffset + 16, littleEndian);
  if (deg === null || min === null || sec === null) return null;
  let decimal = deg + min / 60 + sec / 3600;
  if (ref === 'S' || ref === 'W') decimal = -decimal;
  if (!Number.isFinite(decimal) || Math.abs(decimal) > 180) return null;
  return decimal;
}

export function parseExifDate(exifDate: string | undefined): number | null {
  if (!exifDate) return null;
  // Format: "YYYY:MM:DD HH:MM:SS"
  const match = exifDate.match(/^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
  if (!match) return null;
  const [, y, m, d, hh, mm, ss] = match;
  const date = new Date(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh),
    Number(mm),
    Number(ss)
  );
  const time = date.getTime();
  return Number.isNaN(time) ? null : time;
}

function parseTiffBlock(view: DataView, tiffStart: number): PhotoExif {
  const exif: PhotoExif = {};
  if (tiffStart + 8 > view.byteLength) return exif;

  const byteOrder = view.getUint16(tiffStart, false);
  const littleEndian = byteOrder === 0x4949;
  if (!littleEndian && byteOrder !== 0x4d4d) return exif;

  const magic = view.getUint16(tiffStart + 2, littleEndian);
  if (magic !== 0x002a) return exif;

  const firstIfdRel = view.getUint32(tiffStart + 4, littleEndian);
  const ifd0 = readIfdEntries(view, tiffStart + firstIfdRel, tiffStart, littleEndian);

  const makeEntry = ifd0.get(0x010f);
  if (makeEntry) exif.make = readString(view, makeEntry.valueOffset, makeEntry.count) || undefined;

  const modelEntry = ifd0.get(0x0110);
  if (modelEntry) exif.model = readString(view, modelEntry.valueOffset, modelEntry.count) || undefined;

  const orient = readShortOrLong(view, ifd0.get(0x0112), littleEndian);
  if (orient !== null) exif.orientation = orient;

  const softwareEntry = ifd0.get(0x0131);
  if (softwareEntry) exif.software = readString(view, softwareEntry.valueOffset, softwareEntry.count) || undefined;

  const dateEntry = ifd0.get(0x0132);
  if (dateEntry) exif.dateTimeOriginal = readString(view, dateEntry.valueOffset, dateEntry.count) || undefined;

  const exifPtr = readShortOrLong(view, ifd0.get(0x8769), littleEndian);
  if (exifPtr !== null) {
    const exifIfd = readIfdEntries(view, tiffStart + exifPtr, tiffStart, littleEndian);

    const dtoEntry = exifIfd.get(0x9003);
    if (dtoEntry) {
      const dto = readString(view, dtoEntry.valueOffset, dtoEntry.count);
      if (dto) exif.dateTimeOriginal = dto;
    }

    const expEntry = exifIfd.get(0x829a);
    if (expEntry && expEntry.type === 5) {
      const expVal = readRational(view, expEntry.valueOffset, littleEndian);
      if (expVal !== null) exif.exposureTime = formatExposureTime(expVal);
    }

    const fNumEntry = exifIfd.get(0x829d);
    if (fNumEntry && fNumEntry.type === 5) {
      const fVal = readRational(view, fNumEntry.valueOffset, littleEndian);
      if (fVal !== null && fVal > 0) exif.fNumber = `f/${fVal >= 10 ? fVal.toFixed(0) : fVal.toFixed(1)}`;
    }

    const isoVal = readShortOrLong(view, exifIfd.get(0x8827), littleEndian);
    if (isoVal !== null && isoVal > 0) exif.iso = isoVal;

    const focalEntry = exifIfd.get(0x920a);
    if (focalEntry && focalEntry.type === 5) {
      const focalVal = readRational(view, focalEntry.valueOffset, littleEndian);
      if (focalVal !== null && focalVal > 0) exif.focalLength = `${Math.round(focalVal * 10) / 10} mm`;
    }

    const colorSpaceVal = readShortOrLong(view, exifIfd.get(0xa001), littleEndian);
    if (colorSpaceVal === 1) exif.colorSpace = 'sRGB';
    else if (colorSpaceVal === 65535) exif.colorSpace = 'Uncalibrated';

    const lensEntry = exifIfd.get(0xa434);
    if (lensEntry) exif.lens = readString(view, lensEntry.valueOffset, lensEntry.count) || undefined;
  }

  const gpsPtr = readShortOrLong(view, ifd0.get(0x8825), littleEndian);
  if (gpsPtr !== null) {
    const gpsIfd = readIfdEntries(view, tiffStart + gpsPtr, tiffStart, littleEndian);
    const latRefEntry = gpsIfd.get(0x0001);
    const latEntry = gpsIfd.get(0x0002);
    const lngRefEntry = gpsIfd.get(0x0003);
    const lngEntry = gpsIfd.get(0x0004);
    if (latRefEntry && latEntry && lngRefEntry && lngEntry && latEntry.count >= 3 && lngEntry.count >= 3) {
      const latRef = readString(view, latRefEntry.valueOffset, latRefEntry.count);
      const lngRef = readString(view, lngRefEntry.valueOffset, lngRefEntry.count);
      const lat = parseDmsToDecimal(view, latEntry.valueOffset, littleEndian, latRef);
      const lng = parseDmsToDecimal(view, lngEntry.valueOffset, littleEndian, lngRef);
      if (lat !== null && lng !== null) {
        exif.gps = { lat, lng };
      }
    }
  }

  return exif;
}

export function extractExifFromBuffer(buffer: ArrayBuffer): PhotoExif {
  try {
    const view = new DataView(buffer);
    if (view.byteLength < 12) return {};

    // Check JPEG SOI marker
    if (view.getUint16(0, false) === 0xffd8) {
      let offset = 2;
      while (offset + 4 < view.byteLength) {
        const marker = view.getUint16(offset, false);
        if (marker === 0xffda || marker === 0xffd9) break; // SOS or EOI
        if ((marker & 0xff00) !== 0xff00) break;
        const length = view.getUint16(offset + 2, false);
        if (length < 2) break;

        if (marker === 0xffe1 && offset + 10 <= view.byteLength) {
          const header = readString(view, offset + 4, 6);
          if (header === 'Exif') {
            return parseTiffBlock(view, offset + 10);
          }
        }
        offset += 2 + length;
      }
    }

    // Check raw TIFF header (e.g. DNG / TIFF files)
    const first = view.getUint16(0, false);
    if (first === 0x4949 || first === 0x4d4d) {
      return parseTiffBlock(view, 0);
    }
  } catch {
    return {};
  }
  return {};
}
