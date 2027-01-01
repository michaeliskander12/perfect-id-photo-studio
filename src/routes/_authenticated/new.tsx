import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, ImageUp, Loader2, RefreshCw, Sparkles, Wand2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Page, PrintFrame } from "@/components/brand";
import { FaceGuide } from "@/components/face-guide";
import { PhotoCropper } from "@/components/photo-cropper";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { coverToPhoto, loadImage } from "@/lib/image-client";
import { egp } from "@/lib/labels";
import { createOrder, startAiEdit } from "@/lib/orders.functions";
import type { Service } from "@/lib/pricing";
import { cn } from "@/lib/utils";
import { settingsQuery, TIPS } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/new")({
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery),
  head: () => ({ meta: [{ title: "صورة جديدة — E pic" }, { name: "robots", content: "noindex" }] }),
  component: NewPhoto,
  errorComponent: () => <Page>تعذّر تحميل الصفحة، أعد المحاولة.</Page>,
  notFoundComponent: () => <Page>الصفحة غير موجودة.</Page>,
});

type Step = "tips" | "camera" | "crop" | "review";

function NewPhoto() {
  const { data: settings } = useSuspenseQuery(settingsQuery);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useServerFn(createOrder);
  const startAi = useServerFn(startAiEdit);

  const [step, setStep] = useState<Step>("tips");
  const [service, setService] = useState<Service>("ai");
  const [photo, setPhoto] = useState<string | null>(null);
  const [picked, setPicked] = useState<HTMLImageElement | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    if (step !== "camera") return;
    let cancelled = false;
    setCameraError("");
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch {
        if (!cancelled) setCameraError("لم نتمكن من فتح الكاميرا. اسمح للموقع باستخدامها، أو ارفع صورة من موبايلك.");
      }
    })();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [step, stopCamera]);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    setPhoto(coverToPhoto(video, video.videoWidth, video.videoHeight));
    setPicked(null);
    setStep("review");
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return void toast.error("اختر ملف صورة");
    try {
      const img = await loadImage(URL.createObjectURL(file));
      setPicked(img);
      setPhoto(null);
      setStep("crop");
    } catch {
      toast.error("تعذّر قراءة الصورة، جرّب صورة أخرى");
    }
  }

  async function send() {
    if (!photo) return;
    setSending(true);
    try {
      const { id } = await create({ data: { service, image: photo, note } });
      // The AI edit keeps running on the server while the order page shows its progress.
      if (service === "ai") void startAi({ data: { orderId: id } }).then(() => queryClient.invalidateQueries({ queryKey: ["order", id] }));
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      await navigate({ to: "/orders/$orderId", params: { orderId: id } });
    } catch (error) {
      toast.error(error instanceof Error && /[\u0600-\u06FF]/.test(error.message) ? error.message : "تعذّر إرسال الصورة، حاول مرة أخرى");
      setSending(false);
    }
  }

  const fileInput = (
    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
  );

  if (step === "tips") {
    return (
      <Page className="max-w-xl">
        <h1 className="text-2xl font-bold">صورة جديدة</h1>
        <h2 className="mt-6 text-sm font-semibold text-muted-foreground">اختر طريقة التعديل</h2>
        <div role="radiogroup" aria-label="طريقة التعديل" className="mt-3 grid gap-3">
          {([
            { value: "ai", icon: Sparkles, title: "تعديل فوري بالذكاء الاصطناعي", text: "النتيجة خلال دقيقة تقريبًا", price: settings.priceAi },
            { value: "manual", icon: Wand2, title: "تعديل يدوي من المصوّر", text: "يعدّلها المصوّر بنفسه ويرسلها لك", price: settings.priceManual },
          ] as const).map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={service === option.value}
              onClick={() => setService(option.value)}
              className={cn(
                "grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 bg-card p-4 text-start transition-colors",
                service === option.value ? "border-primary" : "border-border",
              )}
            >
              <option.icon className="size-5 shrink-0 text-primary" />
              <span className="min-w-0">
                <span className="block font-semibold">{option.title}</span>
                <span className="block text-sm text-muted-foreground">{option.text}</span>
              </span>
              <span className="shrink-0 font-display font-bold">{egp(option.price)}</span>
            </button>
          ))}
        </div>

        <h2 className="mt-8 text-sm font-semibold text-muted-foreground">قبل أن تصوّر</h2>
        <ul className="mt-3 space-y-3">
          {TIPS.map((tip) => (
            <li key={tip.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
              <tip.icon className="mt-0.5 size-5 shrink-0 text-primary" />
              <p className="min-w-0 text-sm">
                <span className="font-semibold">{tip.title}: </span>
                <span className="text-muted-foreground">{tip.text}</span>
              </p>
            </li>
          ))}
        </ul>

        <div className="mt-8 grid gap-3">
          <Button size="lg" className="h-12 text-base" onClick={() => setStep("camera")}>
            <Camera /> افتح الكاميرا
          </Button>
          <Button size="lg" variant="outline" className="h-12 text-base" onClick={() => fileRef.current?.click()}>
            <ImageUp /> ارفع صورة من الموبايل
          </Button>
        </div>
        {fileInput}
      </Page>
    );
  }

  if (step === "camera") {
    return (
      <Page className="max-w-md">
        <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-primary">
          <video ref={videoRef} playsInline muted className="size-full -scale-x-100 object-cover" aria-label="معاينة الكاميرا" />
          <FaceGuide />
          {cameraError && (
            <div className="absolute inset-0 flex items-center justify-center bg-primary p-6 text-center text-sm leading-relaxed text-primary-foreground">
              {cameraError}
            </div>
          )}
        </div>
        <p className="mt-3 text-center text-sm text-muted-foreground">ضع وجهك داخل الشكل البيضاوي وكتفيك على الخط.</p>
        <div className="mt-4 grid gap-3">
          {!cameraError && (
            <Button size="lg" className="h-14 text-base" onClick={capture}>
              <Camera /> التقط الصورة
            </Button>
          )}
          <Button size="lg" variant="outline" className="h-12" onClick={() => fileRef.current?.click()}>
            <ImageUp /> ارفع صورة بدلًا من ذلك
          </Button>
          <Button variant="ghost" onClick={() => setStep("tips")}>رجوع</Button>
        </div>
        {fileInput}
      </Page>
    );
  }

  if (step === "crop" && picked) {
    return (
      <Page className="max-w-md">
        <h1 className="mb-4 text-xl font-bold">اضبط الصورة</h1>
        <PhotoCropper image={picked} onChange={setPhoto} />
        <div className="mt-6 grid gap-3">
          <Button size="lg" className="h-12 text-base" disabled={!photo} onClick={() => setStep("review")}>متابعة</Button>
          <Button variant="ghost" onClick={() => setStep("tips")}>رجوع</Button>
        </div>
      </Page>
    );
  }

  return (
    <Page className="max-w-md">
      <h1 className="text-xl font-bold">هل الصورة مناسبة؟</h1>
      <p className="mt-1 text-sm text-muted-foreground">تأكد أن الوجه واضح والإضاءة جيدة قبل الإرسال.</p>
      <PrintFrame className="mx-auto mt-5 max-w-xs">
        {photo && <img src={photo} alt="الصورة التي التقطتها" className="size-full object-cover" />}
      </PrintFrame>
      <label className="mt-5 block text-sm font-medium" htmlFor="note">ملاحظة للمصوّر (اختياري)</label>
      <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} className="mt-1.5" placeholder="مثال: الصورة لجواز السفر" />
      <div className="mt-5 grid gap-3">
        <Button size="lg" className="h-12 text-base" disabled={sending || !photo} onClick={() => void send()}>
          {sending ? <Loader2 className="animate-spin" /> : service === "ai" ? <Sparkles /> : <Wand2 />}
          {service === "ai" ? "عدّلها الآن" : "أرسلها للمصوّر"} · {egp(service === "ai" ? settings.priceAi : settings.priceManual)}
        </Button>
        <Button size="lg" variant="outline" className="h-12" disabled={sending} onClick={() => setStep(picked ? "crop" : "camera")}>
          <RefreshCw /> {picked ? "عدّل الإطار" : "أعد التصوير"}
        </Button>
        <Button asChild variant="ghost"><Link to="/orders">إلغاء</Link></Button>
      </div>
    </Page>
  );
}
