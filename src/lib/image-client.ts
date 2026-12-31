// Browser-side image helpers: everything is reduced to a JPEG data URL before it is sent.
export const PHOTO_WIDTH = 1200;
export const PHOTO_HEIGHT = 1800;

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("تعذّر قراءة الصورة"));
    img.src = src;
  });
}

function canvas2d(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("المتصفح لا يدعم معالجة الصور");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

/** Centre-crops a video frame or image to the 4x6 portrait shape. */
export function coverToPhoto(source: CanvasImageSource, sourceWidth: number, sourceHeight: number): string {
  const { canvas, ctx } = canvas2d(PHOTO_WIDTH, PHOTO_HEIGHT);
  const scale = Math.max(PHOTO_WIDTH / sourceWidth, PHOTO_HEIGHT / sourceHeight);
  const w = sourceWidth * scale;
  const h = sourceHeight * scale;
  ctx.drawImage(source, (PHOTO_WIDTH - w) / 2, (PHOTO_HEIGHT - h) / 2, w, h);
  return canvas.toDataURL("image/jpeg", 0.9);
}

/** Renders the part of the image the customer framed in the cropper (offsets and size in frame pixels). */
export function cropToPhoto(
  img: HTMLImageElement,
  frameWidth: number,
  view: { x: number; y: number; width: number; height: number },
): string {
  const { canvas, ctx } = canvas2d(PHOTO_WIDTH, PHOTO_HEIGHT);
  const f = PHOTO_WIDTH / frameWidth;
  ctx.drawImage(img, view.x * f, view.y * f, view.width * f, view.height * f);
  return canvas.toDataURL("image/jpeg", 0.9);
}

/** Shrinks any picked file (a payment screenshot, an edited photo) so its longest side fits maxSide. */
export async function fileToJpegDataUrl(file: File, maxSide: number, quality = 0.85): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const { canvas, ctx } = canvas2d(Math.round(img.naturalWidth * scale), Math.round(img.naturalHeight * scale));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadFromUrl(url: string, filename: string): Promise<void> {
  try {
    const blob = await (await fetch(url)).blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}
