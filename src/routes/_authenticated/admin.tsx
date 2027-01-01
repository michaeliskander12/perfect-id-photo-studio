import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Download, ImageUp, Loader2, PackageCheck, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page, StatusBadge } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import {
  adminListOrders,
  adminMarkDelivered,
  adminReviewPayment,
  adminUpdateSettings,
  adminUploadResult,
  claimAdmin,
} from "@/lib/admin.functions";
import { downloadFromUrl, fileToJpegDataUrl } from "@/lib/image-client";
import { DELIVERY_LABEL, egp, formatDate, METHOD_LABEL, SERVICE_LABEL } from "@/lib/labels";
import type { AdminOrderDto, SiteSettings } from "@/lib/orders.server";
import { settingsQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

const TABS = ["payments", "edits", "print", "all", "settings"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = {
  payments: "مراجعة الدفع",
  edits: "تحتاج تعديل",
  print: "للطباعة",
  all: "كل الطلبات",
  settings: "الإعدادات",
};

export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => {
    const tab = search["tab"];
    return TABS.includes(tab as Tab) ? { tab: tab as Tab } : {};
  },
  loader: () => claimAdmin(),
  head: () => ({ meta: [{ title: "لوحة التحكم — E pic" }, { name: "robots", content: "noindex" }] }),
  component: AdminPage,
  errorComponent: () => <Page>تعذّر تحميل لوحة التحكم، أعد المحاولة.</Page>,
  notFoundComponent: () => <Page>الصفحة غير موجودة.</Page>,
});

function AdminPage() {
  const { isAdmin } = Route.useLoaderData();
  const { tab = "payments" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { signOut, email } = useAuth();
  const list = useServerFn(adminListOrders);
  const listTab = tab === "settings" ? "payments" : tab;
  const orders = useQuery({
    queryKey: ["admin-orders", listTab],
    queryFn: () => list({ data: { tab: listTab } }),
    enabled: isAdmin,
    refetchInterval: 20_000,
  });

  if (!isAdmin) {
    return (
      <Page className="max-w-md">
        <h1 className="mt-6 text-2xl font-bold">هذه الصفحة للمدير فقط</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          الحساب <span dir="ltr">{email}</span> غير مصرّح له بدخول لوحة التحكم. العملاء يسجّلون برقم الموبايل.
        </p>
        <Button className="mt-5" onClick={() => void signOut()}>تسجيل الخروج</Button>
      </Page>
    );
  }

  const counts = orders.data?.counts;
  return (
    <Page className="max-w-4xl">
      <h1 className="text-2xl font-bold">لوحة التحكم</h1>
      <div role="tablist" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2">
        {TABS.map((t) => {
          const n = t === "payments" ? counts?.payments : t === "edits" ? counts?.edits : t === "print" ? counts?.print : undefined;
          return (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => void navigate({ to: ".", search: { tab: t } })}
              className={cn("inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium", tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card")}>
              {TAB_LABEL[t]}
              {n ? <span className="rounded-full bg-flash px-1.5 text-xs text-flash-foreground">{n.toLocaleString("ar-EG")}</span> : null}
            </button>
          );
        })}
      </div>

      {tab === "settings" ? (
        <SettingsForm />
      ) : orders.isPending ? (
        <p className="mt-10 flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> جارٍ التحميل</p>
      ) : orders.isError ? (
        <div className="mt-10 text-center">
          <p className="text-sm text-destructive">تعذّر تحميل الطلبات.</p>
          <Button variant="outline" className="mt-3" onClick={() => void orders.refetch()}>إعادة المحاولة</Button>
        </div>
      ) : orders.data.orders.length === 0 ? (
        <p className="mt-10 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">لا توجد طلبات هنا الآن.</p>
      ) : (
        <ul className="mt-4 grid gap-4 md:grid-cols-2">
          {orders.data.orders.map((order) => (
            <li key={order.id}><OrderCard order={order} /></li>
          ))}
        </ul>
      )}
    </Page>
  );
}

function Thumb({ url, label }: { url: string | null; label: string }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block min-w-0">
      <span className="block aspect-[2/3] overflow-hidden rounded-sm bg-muted ring-1 ring-border">
        <img src={url} alt={label} loading="lazy" className="size-full object-cover" />
      </span>
      <span className="mt-1 block text-center text-xs text-muted-foreground">{label}</span>
    </a>
  );
}

function OrderCard({ order }: { order: AdminOrderDto }) {
  const queryClient = useQueryClient();
  const review = useServerFn(adminReviewPayment);
  const upload = useServerFn(adminUploadResult);
  const deliver = useServerFn(adminMarkDelivered);
  const fileRef = useRef<HTMLInputElement>(null);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");

  const done = (result: { ok: true } | { ok: false; error: string }, message: string) => {
    if (!result.ok) return void toast.error(result.error);
    toast.success(message);
    setRejecting(false);
    void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
  };
  const fail = () => toast.error("تعذّر تنفيذ العملية، حاول مرة أخرى");
  const decide = useMutation({
    mutationFn: (approve: boolean) => review({ data: { orderId: order.id, approve, note } }),
    onSuccess: (r, approve) => done(r, approve ? "تم قبول الدفع" : "تم رفض الدفع"),
    onError: fail,
  });
  const send = useMutation({
    mutationFn: async (file: File) => upload({ data: { orderId: order.id, image: await fileToJpegDataUrl(file, 2400, 0.92) } }),
    onSuccess: (r) => done(r, "تم رفع الصورة وإرسالها للعميل"),
    onError: fail,
  });
  const delivered = useMutation({
    mutationFn: () => deliver({ data: { orderId: order.id } }),
    onSuccess: (r) => done(r, "تم تسجيل التسليم"),
    onError: fail,
  });
  const canUpload = ["awaiting_edit", "failed", "ready", "payment_rejected", "processing"].includes(order.status);

  return (
    <article className="rounded-xl border border-border bg-card p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-semibold">#{order.orderNo} · {order.customerName || "عميل"}</h2>
          <p className="text-sm text-muted-foreground"><a href={`tel:${order.customerPhone}`} dir="ltr">{order.customerPhone}</a> · {formatDate(order.createdAt)}</p>
        </div>
        <StatusBadge status={order.status} />
      </div>
      <p className="mt-2 text-sm">
        {SERVICE_LABEL[order.service]}
        {order.delivery && ` · ${DELIVERY_LABEL[order.delivery]}`}
        {` · ${egp(order.priceTotal ?? order.priceService)}`}
        {order.paymentMethod && ` · ${METHOD_LABEL[order.paymentMethod]}`}
      </p>
      {order.customerNote && <p className="mt-1 text-sm text-muted-foreground">ملاحظة العميل: {order.customerNote}</p>}
      {order.delivery === "print" && order.address && (
        <p className="mt-1 text-sm text-muted-foreground">الاستلام: {order.recipientName} — {order.address}</p>
      )}

      <div className="mt-3 grid grid-cols-3 gap-3">
        <Thumb url={order.originalUrl} label="الأصلية" />
        <Thumb url={order.resultUrl} label="النتيجة" />
        <Thumb url={order.proofUrl} label="إثبات الدفع" />
      </div>

      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) send.mutate(file);
      }} />
      <div className="mt-4 flex flex-wrap gap-2">
        {order.status === "payment_review" && !rejecting && (
          <>
            <Button disabled={decide.isPending} onClick={() => decide.mutate(true)}><Check /> قبول الدفع</Button>
            <Button variant="outline" disabled={decide.isPending} onClick={() => setRejecting(true)}><X /> رفض</Button>
          </>
        )}
        {order.originalUrl && (
          <Button variant="outline" onClick={() => void downloadFromUrl(order.originalUrl ?? "", `epic-${order.orderNo}-original.jpg`)}>
            <Download /> الأصلية
          </Button>
        )}
        {order.resultUrl && (
          <Button variant="outline" onClick={() => void downloadFromUrl(order.resultUrl ?? "", `epic-${order.orderNo}.jpg`)}>
            <Download /> النتيجة
          </Button>
        )}
        {canUpload && (
          <Button variant={order.status === "awaiting_edit" || order.status === "failed" ? "default" : "outline"} disabled={send.isPending} onClick={() => fileRef.current?.click()}>
            {send.isPending ? <Loader2 className="animate-spin" /> : <ImageUp />} {order.resultUrl ? "استبدال النتيجة" : "رفع الصورة المعدّلة"}
          </Button>
        )}
        {order.status === "paid" && order.delivery === "print" && (
          <Button disabled={delivered.isPending} onClick={() => delivered.mutate()}><PackageCheck /> تم التسليم</Button>
        )}
      </div>
      {rejecting && (
        <div className="mt-3 space-y-2">
          <Label htmlFor={`reject-${order.id}`}>سبب الرفض (يظهر للعميل)</Label>
          <Textarea id={`reject-${order.id}`} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: المبلغ المحوّل أقل من المطلوب" />
          <div className="flex gap-2">
            <Button variant="destructive" disabled={decide.isPending} onClick={() => decide.mutate(false)}>تأكيد الرفض</Button>
            <Button variant="ghost" onClick={() => setRejecting(false)}>إلغاء</Button>
          </div>
        </div>
      )}
    </article>
  );
}

function SettingsForm() {
  const queryClient = useQueryClient();
  const settings = useQuery(settingsQuery);
  const save = useServerFn(adminUpdateSettings);
  const [form, setForm] = useState<SiteSettings | null>(null);
  useEffect(() => {
    if (settings.data) setForm((current) => current ?? settings.data);
  }, [settings.data]);
  const mutation = useMutation({
    mutationFn: (data: SiteSettings) => save({ data }),
    onSuccess: (result) => {
      if (!result.ok) return void toast.error(result.error);
      toast.success("تم حفظ الإعدادات");
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: () => toast.error("تعذّر حفظ الإعدادات"),
  });

  if (!form) return <p className="mt-10 text-center text-sm text-muted-foreground">جارٍ التحميل</p>;
  const set = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => setForm({ ...form, [key]: value });
  const price = (key: "priceAi" | "priceManual" | "pricePrint", label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={key}>{label}</Label>
      <Input id={key} type="number" min={0} inputMode="numeric" dir="ltr" className="h-11 text-left" value={form[key]} onChange={(e) => set(key, Math.max(0, Math.round(Number(e.target.value) || 0)))} />
    </div>
  );
  const text = (key: "vodafoneCashNumber" | "instapayHandle" | "bankName" | "bankAccount" | "bankHolder", label: string, ltr = true) => (
    <div className="space-y-1.5">
      <Label htmlFor={key}>{label}</Label>
      <Input id={key} dir={ltr ? "ltr" : "rtl"} className={cn("h-11", ltr && "text-left")} maxLength={200} value={form[key]} onChange={(e) => set(key, e.target.value)} />
    </div>
  );

  return (
    <form className="mt-4 max-w-xl space-y-8" onSubmit={(e: FormEvent) => { e.preventDefault(); mutation.mutate(form); }}>
      <section>
        <h2 className="text-lg font-semibold">الأسعار (بالجنيه)</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {price("priceAi", "تعديل بالذكاء الاصطناعي")}
          {price("priceManual", "تعديل يدوي")}
          {price("pricePrint", "إضافة النسخة المطبوعة")}
        </div>
      </section>
      <section>
        <h2 className="text-lg font-semibold">بيانات الدفع</h2>
        <p className="mt-1 text-sm text-muted-foreground">الطريقة التي تتركها فارغة لا تظهر للعميل.</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {text("vodafoneCashNumber", "رقم Vodafone Cash")}
          {text("instapayHandle", "عنوان InstaPay")}
          {text("bankName", "اسم البنك", false)}
          {text("bankAccount", "رقم الحساب البنكي")}
          {text("bankHolder", "اسم صاحب الحساب", false)}
        </div>
      </section>
      <section>
        <h2 className="text-lg font-semibold">رسالة استلام النسخة المطبوعة</h2>
        <Textarea className="mt-3" rows={3} maxLength={400} value={form.pickupNote} onChange={(e) => set("pickupNote", e.target.value)} placeholder="مثال: الاستلام من الاستوديو خلال 24 ساعة" />
      </section>
      <Button type="submit" className="h-11 px-8" disabled={mutation.isPending}>
        {mutation.isPending && <Loader2 className="animate-spin" />} حفظ الإعدادات
      </Button>
    </form>
  );
}
