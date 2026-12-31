// Pure-JS image work (the server runtime has no canvas): decode, resize to 4x6 and stamp the preview watermark.
import jpeg from "jpeg-js";
import UPNG from "upng-js";
import { WATERMARK_TILE_PNG_BASE64 } from "./watermark-tile.server";

export interface Bitmap {
  width: number;
  height: number;
  data: Uint8Array; // RGBA
}

export const FINAL_WIDTH = 1200;
export const FINAL_HEIGHT = 1800;
const PREVIEW_WIDTH = 600;
const PREVIEW_HEIGHT = 900;

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}

export function decodeImage(bytes: Uint8Array): Bitmap {
  if (isJpeg(bytes)) {
    const out = jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 256, maxResolutionInMP: 30 });
    return { width: out.width, height: out.height, data: out.data };
  }
  if (isPng(bytes)) {
    const png = UPNG.decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    const frame = UPNG.toRGBA8(png)[0];
    if (!frame) throw new Error("Empty PNG");
    return { width: png.width, height: png.height, data: new Uint8Array(frame) };
  }
  throw new Error("Unsupported image format");
}

/** Centre-crops to the target aspect ratio and resamples (box filter down, bilinear up). Output is opaque. */
export function resizeCover(src: Bitmap, width: number, height: number): Bitmap {
  const scale = Math.min(src.width / width, src.height / height);
  const cropW = width * scale;
  const cropH = height * scale;
  const offX = (src.width - cropW) / 2;
  const offY = (src.height - cropH) / 2;
  const out = new Uint8Array(width * height * 4);
  const s = src.data;
  const sw = src.width;
  const sh = src.height;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      if (scale > 1) {
        const x0 = Math.floor(offX + x * scale);
        const y0 = Math.floor(offY + y * scale);
        const x1 = Math.min(sw, Math.max(x0 + 1, Math.floor(offX + (x + 1) * scale)));
        const y1 = Math.min(sh, Math.max(y0 + 1, Math.floor(offY + (y + 1) * scale)));
        let n = 0;
        for (let yy = y0; yy < y1; yy++) {
          for (let xx = x0; xx < x1; xx++) {
            const i = (yy * sw + xx) * 4;
            const a = (s[i + 3] ?? 255) / 255;
            r += (s[i] ?? 0) * a + 255 * (1 - a);
            g += (s[i + 1] ?? 0) * a + 255 * (1 - a);
            b += (s[i + 2] ?? 0) * a + 255 * (1 - a);
            n++;
          }
        }
        if (n > 0) {
          r /= n;
          g /= n;
          b /= n;
        }
      } else {
        const fx = Math.min(sw - 1, Math.max(0, offX + (x + 0.5) * scale - 0.5));
        const fy = Math.min(sh - 1, Math.max(0, offY + (y + 0.5) * scale - 0.5));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const x1 = Math.min(sw - 1, x0 + 1);
        const y1 = Math.min(sh - 1, y0 + 1);
        const tx = fx - x0;
        const ty = fy - y0;
        const corners: Array<[number, number, number]> = [
          [x0, y0, (1 - tx) * (1 - ty)],
          [x1, y0, tx * (1 - ty)],
          [x0, y1, (1 - tx) * ty],
          [x1, y1, tx * ty],
        ];
        for (const [cx, cy, w] of corners) {
          const i = (cy * sw + cx) * 4;
          const a = (s[i + 3] ?? 255) / 255;
          r += ((s[i] ?? 0) * a + 255 * (1 - a)) * w;
          g += ((s[i + 1] ?? 0) * a + 255 * (1 - a)) * w;
          b += ((s[i + 2] ?? 0) * a + 255 * (1 - a)) * w;
        }
      }
      const o = (y * width + x) * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = 255;
    }
  }
  return { width, height, data: out };
}

export function encodeJpeg(bitmap: Bitmap, quality: number): Uint8Array {
  const encoded = jpeg.encode({ data: bitmap.data, width: bitmap.width, height: bitmap.height }, quality);
  return new Uint8Array(encoded.data);
}

function loadTile(): { width: number; height: number; alpha: Uint8Array } {
  const bytes = base64ToBytes(WATERMARK_TILE_PNG_BASE64);
  const png = UPNG.decode(bytes.buffer as ArrayBuffer);
  const frame = UPNG.toRGBA8(png)[0];
  if (!frame) throw new Error("Watermark tile missing");
  const rgba = new Uint8Array(frame);
  const alpha = new Uint8Array(png.width * png.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4] ?? 0;
  return { width: png.width, height: png.height, alpha };
}

/** Stamps the repeating watermark: a dark layer that shows on white backdrops and a light one that shows on dark areas. */
export function stampWatermark(bitmap: Bitmap): void {
  const tile = loadTile();
  const { width, height, data } = bitmap;
  const at = (x: number, y: number) => {
    const row = Math.floor(y / tile.height);
    const tx = (((x + (row % 2) * (tile.width / 2)) % tile.width) + tile.width) % tile.width;
    const ty = ((y % tile.height) + tile.height) % tile.height;
    return (tile.alpha[ty * tile.width + Math.floor(tx)] ?? 0) / 255;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dark = at(x, y) * 0.42;
      const light = at(x - 2, y - 2) * 0.5;
      if (dark === 0 && light === 0) continue;
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        let v = data[i + c] ?? 0;
        v = v * (1 - light) + 255 * light;
        v = v * (1 - dark) + 40 * dark;
        data[i + c] = v;
      }
    }
  }
}

/** From any uploaded or generated image: the clean 4x6 file to deliver and the small watermarked preview. */
export function buildDeliverables(source: Uint8Array): { final: Uint8Array; preview: Uint8Array } {
  const decoded = decodeImage(source);
  const finalBitmap = resizeCover(decoded, FINAL_WIDTH, FINAL_HEIGHT);
  const final = encodeJpeg(finalBitmap, 92);
  const previewBitmap = resizeCover(finalBitmap, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  stampWatermark(previewBitmap);
  const preview = encodeJpeg(previewBitmap, 72);
  return { final, preview };
}
