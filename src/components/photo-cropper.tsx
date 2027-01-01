import { useEffect, useRef, useState, type PointerEvent } from "react";
import { FaceGuide } from "@/components/face-guide";
import { Slider } from "@/components/ui/slider";
import { cropToPhoto } from "@/lib/image-client";

interface View {
  x: number;
  y: number;
  zoom: number;
}

/** Lets the customer drag and zoom an uploaded photo until the face sits inside the guide. */
export function PhotoCropper({ image, onChange }: { image: HTMLImageElement; onChange: (dataUrl: string) => void }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 });
  const drag = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setFrameWidth(el.clientWidth));
    observer.observe(el);
    setFrameWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);

  const frameHeight = frameWidth * 1.5;
  const base = frameWidth ? Math.max(frameWidth / image.naturalWidth, frameHeight / image.naturalHeight) : 0;
  const width = image.naturalWidth * base * view.zoom;
  const height = image.naturalHeight * base * view.zoom;
  const clamp = (v: number, size: number, frame: number) => Math.min(0, Math.max(frame - size, v));
  // Offsets are stored relative to a centred image so a resize keeps the framing.
  const x = clamp((frameWidth - width) / 2 + view.x, width, frameWidth);
  const y = clamp((frameHeight - height) / 2 + view.y, height, frameHeight);

  useEffect(() => {
    if (!frameWidth) return;
    const id = setTimeout(() => onChange(cropToPhoto(image, frameWidth, { x, y, width, height })), 120);
    return () => clearTimeout(id);
  }, [image, frameWidth, x, y, width, height, onChange]);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startX: e.clientX, startY: e.clientY, x: x - (frameWidth - width) / 2, y: y - (frameHeight - height) / 2 };
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    setView((v) => ({ ...v, x: d.x + e.clientX - d.startX, y: d.y + e.clientY - d.startY }));
  }

  return (
    <div>
      <div
        ref={frameRef}
        dir="ltr"
        className="relative aspect-[2/3] w-full touch-none overflow-hidden rounded-xl bg-primary select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {frameWidth > 0 && (
          <img src={image.src} alt="صورتك" draggable={false} className="absolute max-w-none" style={{ left: x, top: y, width, height }} />
        )}
        <FaceGuide />
      </div>
      <div className="mt-4 flex items-center gap-3">
        <span className="shrink-0 text-sm text-muted-foreground">تكبير</span>
        <Slider dir="rtl" aria-label="تكبير الصورة" min={1} max={3} step={0.01} value={[view.zoom]} onValueChange={(v) => setView((prev) => ({ ...prev, zoom: v[0] ?? 1 }))} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">اسحب الصورة حتى يكون وجهك داخل الشكل البيضاوي.</p>
    </div>
  );
}
