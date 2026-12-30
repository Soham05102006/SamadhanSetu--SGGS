import crypto from "node:crypto";

/**
 * Computes cryptographic SHA-256 hash of exact file bytes.
 */
export function computeSha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * Computes a deterministic 64-bit perceptual fingerprint (16 hex chars).
 *
 * Strategy:
 * 1. If optional native package 'sharp' is installed, decodes real pixels,
 *    resizes to 9x8 grayscale, and computes a true difference hash (dHash).
 * 2. Otherwise falls back to a pure-Node deterministic 64-bucket byte-energy
 *    difference hash on the payload body (handles exact/near-copy detection
 *    cleanly without requiring native C++ build dependencies on Windows).
 *
 * Every caller receives `method` so reports honestly state how the hash was derived.
 */
export async function computePerceptualHash(
  buffer: Buffer
): Promise<{ phash: string | null; method: "SHARP_DHASH" | "BYTE_DHASH" | "UNAVAILABLE" }> {
  if (!buffer || buffer.length < 32) {
    return { phash: null, method: "UNAVAILABLE" };
  }

  // Optional pixel-level dHash via sharp when installed
  try {
    const modName = "sharp";
    const sharpMod = (await import(/* webpackIgnore: true */ modName)) as {
      default?: (input: Buffer) => {
        grayscale: () => {
          resize: (w: number, h: number, opts?: { fit: string }) => {
            raw: () => { toBuffer: () => Promise<Buffer> };
          };
        };
      };
    };
    const sharpFn = sharpMod.default ?? (sharpMod as unknown as NonNullable<typeof sharpMod.default>);
    if (typeof sharpFn === "function") {
      const pixels = await sharpFn(buffer)
        .grayscale()
        .resize(9, 8, { fit: "fill" })
        .raw()
        .toBuffer();
      if (pixels.length === 72) {
        let bits = "";
        for (let row = 0; row < 8; row++) {
          for (let col = 0; col < 8; col++) {
            const left = pixels[row * 9 + col];
            const right = pixels[row * 9 + col + 1];
            bits += left > right ? "1" : "0";
          }
        }
        return { phash: bitsToHex(bits), method: "SHARP_DHASH" };
      }
    }
  } catch {
    // Graceful fallback below
  }

  // Pure-Node deterministic 64-bit energy difference hash (skips initial container headers when large)
  const start = buffer.length > 512 ? Math.min(128, Math.floor(buffer.length * 0.05)) : 0;
  const slice = buffer.subarray(start);
  const buckets = 65;
  const bucketSize = Math.max(1, Math.floor(slice.length / buckets));
  const energies: number[] = [];

  for (let i = 0; i < buckets; i++) {
    const bStart = i * bucketSize;
    const bEnd = i === buckets - 1 ? slice.length : Math.min(slice.length, bStart + bucketSize);
    let sum = 0;
    const step = Math.max(1, Math.floor((bEnd - bStart) / 64));
    let count = 0;
    for (let j = bStart; j < bEnd; j += step) {
      sum += slice[j];
      count += 1;
    }
    energies.push(count > 0 ? sum / count : 0);
  }

  let bits = "";
  for (let i = 0; i < 64; i++) {
    bits += energies[i] > energies[i + 1] ? "1" : "0";
  }
  return { phash: bitsToHex(bits), method: "BYTE_DHASH" };
}

function bitsToHex(bits: string): string {
  let hex = "";
  for (let i = 0; i < bits.length; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex.padStart(16, "0");
}

/**
 * Computes Hamming distance between two 16-hex-char (64-bit) perceptual hashes.
 */
export function hammingDistance(hashA: string | null | undefined, hashB: string | null | undefined): number | null {
  if (!hashA || !hashB || hashA.length !== 16 || hashB.length !== 16) return null;
  let dist = 0;
  for (let i = 0; i < 16; i++) {
    const a = parseInt(hashA[i], 16);
    const b = parseInt(hashB[i], 16);
    if (Number.isNaN(a) || Number.isNaN(b)) return null;
    let xor = a ^ b;
    while (xor > 0) {
      dist += xor & 1;
      xor >>= 1;
    }
  }
  return dist;
}

/**
 * Converts a 64-bit Hamming distance to similarity percentage (0..100).
 */
export function hashSimilarityPct(distance: number | null): number | null {
  if (distance === null) return null;
  return Math.max(0, Math.min(100, Math.round(((64 - distance) / 64) * 1000) / 10));
}

/**
 * Computes a normalized 16-bin byte histogram difference percentage (0..100).
 */
export function computeHistogramDeltaPct(bufA: Buffer, bufB: Buffer): number {
  const hist = (buf: Buffer) => {
    const bins = new Float64Array(16);
    const step = Math.max(1, Math.floor(buf.length / 4096));
    let total = 0;
    for (let i = 0; i < buf.length; i += step) {
      bins[buf[i] >> 4] += 1;
      total += 1;
    }
    if (total > 0) {
      for (let i = 0; i < 16; i++) bins[i] /= total;
    }
    return bins;
  };
  const a = hist(bufA);
  const b = hist(bufB);
  let l1 = 0;
  for (let i = 0; i < 16; i++) l1 += Math.abs(a[i] - b[i]);
  return Math.min(100, Math.round((l1 / 2) * 1000) / 10);
}
