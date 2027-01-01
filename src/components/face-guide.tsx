/** Dimmed overlay with an oval cut-out for the face and a shoulder line, drawn over the camera or the cropper. */
export function FaceGuide() {
  return (
    <svg viewBox="0 0 200 300" className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <mask id="face-cutout">
          <rect width="200" height="300" fill="white" />
          <ellipse cx="100" cy="122" rx="50" ry="66" fill="black" />
        </mask>
      </defs>
      <rect width="200" height="300" fill="black" fillOpacity="0.45" mask="url(#face-cutout)" />
      <ellipse cx="100" cy="122" rx="50" ry="66" fill="none" className="stroke-flash" strokeWidth="1.6" strokeDasharray="5 4" />
      <path d="M20 262 C40 214 72 206 100 206 C128 206 160 214 180 262" fill="none" stroke="white" strokeOpacity="0.8" strokeWidth="1.4" strokeDasharray="5 4" />
      <path d="M100 52v8M100 184v8M46 122h8M146 122h8" stroke="white" strokeOpacity="0.8" strokeWidth="1.2" />
    </svg>
  );
}
