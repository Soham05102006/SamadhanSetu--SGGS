import { computeSha256 } from "./image-hash";
import type { EvidenceMetadataResult } from "./verification-types";

function detectFormat(buf: Buffer, mimeType?: string | null): string {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "JPEG";
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "PNG";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "WEBP";
  }
  if (buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF") return "PDF";
  return mimeType ? mimeType.toUpperCase() : "UNKNOWN";
}

function readPngDimensions(buf: Buffer): { width: number | null; height: number | null } {
  if (buf.length < 24) return { width: null, height: null };
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function readJpegDimensions(buf: Buffer): { width: number | null; height: number | null } {
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) break;
    const marker = buf[offset + 1];
    const len = buf.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      return {
        height: buf.readUInt16BE(offset + 5),
        width: buf.readUInt16BE(offset + 7),
      };
    }
    if (len < 2) break;
    offset += 2 + len;
  }
  return { width: null, height: null };
}

function readWebpDimensions(buf: Buffer): { width: number | null; height: number | null } {
  if (buf.length < 30) return { width: null, height: null };
  const chunkType = buf.subarray(12, 16).toString("ascii");
  if (chunkType === "VP8X" && buf.length >= 30) {
    const width = 1 + buf.readUIntLE(24, 3);
    const height = 1 + buf.readUIntLE(27, 3);
    return { width, height };
  }
  return { width: null, height: null };
}

interface ExifInfo {
  cameraMake: string | null;
  cameraModel: string | null;
  exifDateTime: string | null;
  exifLat: number | null;
  exifLng: number | null;
}

function parseDmsRational(
  buf: Buffer,
  offset: number,
  le: boolean
): number | null {
  if (offset + 24 > buf.length) return null;
  const readU32 = (o: number) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const readRatio = (o: number) => {
    const num = readU32(o);
    const den = readU32(o + 4);
    return den === 0 ? 0 : num / den;
  };
  const deg = readRatio(offset);
  const min = readRatio(offset + 8);
  const sec = readRatio(offset + 16);
  return deg + min / 60 + sec / 3600;
}

function readAscii(buf: Buffer, offset: number, count: number): string | null {
  if (offset < 0 || count <= 0 || offset + count > buf.length) return null;
  return buf.subarray(offset, offset + count).toString("ascii").replace(/\0+$/, "").trim() || null;
}

/**
 * Pure-Node JPEG EXIF APP1 parser. Handles missing/corrupted EXIF gracefully.
 */
function parseJpegExif(buf: Buffer): ExifInfo {
  const empty: ExifInfo = {
    cameraMake: null,
    cameraModel: null,
    exifDateTime: null,
    exifLat: null,
    exifLng: null,
  };
  if (buf.length < 16 || buf[0] !== 0xff || buf[1] !== 0xd8) return empty;

  let offset = 2;
  while (offset + 4 < buf.length && buf[offset] === 0xff) {
    const marker = buf[offset + 1];
    const len = buf.readUInt16BE(offset + 2);
    if (len < 2 || offset + 2 + len > buf.length) break;

    if (marker === 0xe1 && buf.subarray(offset + 4, offset + 10).toString("ascii") === "Exif\0\0") {
      const tiffStart = offset + 10;
      if (tiffStart + 8 > buf.length) return empty;
      const endian = buf.subarray(tiffStart, tiffStart + 2).toString("ascii");
      const le = endian === "II";
      if (endian !== "II" && endian !== "MM") return empty;

      const readU16 = (o: number) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
      const readU32 = (o: number) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));

      const ifd0Offset = tiffStart + readU32(tiffStart + 4);
      if (ifd0Offset + 2 > buf.length) return empty;

      let exifSubOffset: number | null = null;
      let gpsIfdOffset: number | null = null;

      const parseIfd = (dirStart: number, onEntry: (tag: number, type: number, count: number, valOff: number) => void) => {
        if (dirStart + 2 > buf.length) return;
        const entries = readU16(dirStart);
        for (let i = 0; i < entries; i++) {
          const entry = dirStart + 2 + i * 12;
          if (entry + 12 > buf.length) break;
          onEntry(readU16(entry), readU16(entry + 2), readU32(entry + 4), entry + 8);
        }
      };

      const info: ExifInfo = { ...empty };

      parseIfd(ifd0Offset, (tag, type, count, valOff) => {
        const ptr = type === 2 && count > 4 ? tiffStart + readU32(valOff) : valOff;
        if (tag === 0x010f) info.cameraMake = readAscii(buf, ptr, count);
        if (tag === 0x0110) info.cameraModel = readAscii(buf, ptr, count);
        if (tag === 0x0132 && !info.exifDateTime) info.exifDateTime = readAscii(buf, ptr, count);
        if (tag === 0x8769) exifSubOffset = tiffStart + readU32(valOff);
        if (tag === 0x8825) gpsIfdOffset = tiffStart + readU32(valOff);
      });

      if (exifSubOffset) {
        parseIfd(exifSubOffset, (tag, type, count, valOff) => {
          if (tag === 0x9003) {
            const ptr = type === 2 && count > 4 ? tiffStart + readU32(valOff) : valOff;
            info.exifDateTime = readAscii(buf, ptr, count) || info.exifDateTime;
          }
        });
      }

      if (gpsIfdOffset) {
        let latRef = "N";
        let lngRef = "E";
        let latVal: number | null = null;
        let lngVal: number | null = null;
        parseIfd(gpsIfdOffset, (tag, _type, count, valOff) => {
          if (tag === 0x0001) latRef = readAscii(buf, valOff, Math.min(count, 2)) || "N";
          if (tag === 0x0002) latVal = parseDmsRational(buf, tiffStart + readU32(valOff), le);
          if (tag === 0x0003) lngRef = readAscii(buf, valOff, Math.min(count, 2)) || "E";
          if (tag === 0x0004) lngVal = parseDmsRational(buf, tiffStart + readU32(valOff), le);
        });
        if (latVal !== null && Number.isFinite(latVal)) {
          info.exifLat = Math.round((latRef.toUpperCase() === "S" ? -latVal : latVal) * 1e6) / 1e6;
        }
        if (lngVal !== null && Number.isFinite(lngVal)) {
          info.exifLng = Math.round((lngRef.toUpperCase() === "W" ? -lngVal : lngVal) * 1e6) / 1e6;
        }
      }

      return info;
    }

    offset += 2 + len;
  }

  return empty;
}

function parseExifDateToIso(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function extractEvidenceMetadata(
  buffer: Buffer,
  options: { mimeType?: string | null; uploadTimestamp: string; complaintSubmittedAt?: string | null }
): EvidenceMetadataResult {
  const format = detectFormat(buffer, options.mimeType);
  const sha256 = computeSha256(buffer);
  let dims: { width: number | null; height: number | null } = { width: null, height: null };
  let exif: ExifInfo = {
    cameraMake: null,
    cameraModel: null,
    exifDateTime: null,
    exifLat: null,
    exifLng: null,
  };

  try {
    if (format === "JPEG") {
      dims = readJpegDimensions(buffer);
      exif = parseJpegExif(buffer);
    } else if (format === "PNG") {
      dims = readPngDimensions(buffer);
    } else if (format === "WEBP") {
      dims = readWebpDimensions(buffer);
    }
  } catch {
    // Never fail verification on malformed image metadata
  }

  const parsedExifIso = parseExifDateToIso(exif.exifDateTime);
  const timestampWarnings: string[] = [];
  const notes: string[] = [];

  if (!parsedExifIso) {
    notes.push("Image creation timestamp metadata (EXIF DateTimeOriginal) is unavailable.");
  } else {
    const exifMs = new Date(parsedExifIso).getTime();
    const uploadMs = new Date(options.uploadTimestamp).getTime();
    if (exifMs > uploadMs + 24 * 3600 * 1000) {
      timestampWarnings.push("EXIF capture timestamp is more than 24 hours ahead of server upload time.");
    }
    if (options.complaintSubmittedAt) {
      const compMs = new Date(options.complaintSubmittedAt).getTime();
      if (Number.isFinite(compMs) && exifMs < compMs - 24 * 3600 * 1000) {
        timestampWarnings.push("EXIF capture timestamp predates the citizen complaint submission date.");
      }
    }
  }

  if (exif.exifLat === null || exif.exifLng === null) {
    notes.push("Embedded EXIF GPS coordinates are unavailable (many phones/messaging apps strip metadata).");
  }
  if (!exif.cameraMake && !exif.cameraModel) {
    notes.push("Camera/device metadata is unavailable.");
  }

  return {
    format,
    width: dims.width,
    height: dims.height,
    sizeBytes: buffer.length,
    sha256,
    cameraMake: exif.cameraMake,
    cameraModel: exif.cameraModel,
    exifDateTime: parsedExifIso || exif.exifDateTime,
    exifLat: exif.exifLat,
    exifLng: exif.exifLng,
    hasExifGps: exif.exifLat !== null && exif.exifLng !== null,
    hasExifTimestamp: Boolean(exif.exifDateTime),
    uploadTimestamp: options.uploadTimestamp,
    timestampWarnings,
    notes,
  };
}
