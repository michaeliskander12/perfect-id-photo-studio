import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Clock, Download, ImageUp, Loader2, Printer, RefreshCw, Smartphone, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Page, PrintFrame, StatusBadge } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { downloadFromUrl, fileToJpegDataUrl } from "@/lib/image-client";
import { DELIVERY_LABEL, egp, METHOD_LABEL, SERVICE_LABEL } from "@/lib/labels";
import { getMyOrder, startAiEdit, submitPayment } from "@/lib/orders.functions";
import type { OrderDto, SiteSettings } from "@/lib/orders.server";
import { canSubmitPayment, orderTotal, type Delivery, type PaymentMethod } from "@/lib/pricing";
import { settingsQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

const orderQuery = (orderId: string) =>
  queryOptions({
    queryKey: ["order", orderId],
    queryFn: async () => {
      const order = await getMyOrder({ data: { orderId } });
      if (!order) throw notFound();
      return order;
    },
    // Poll while the customer is waiting on the AI, the photographer or the payment review.
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status === "processing") return 4000;
      if (status === "awaiting_edit" || status === "payment_review") return 15000;
      return false;
    },
  });

export const Route = createFileRoute("/_authenticated/orders/$orderId")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(orderQuery(params.orderId)),
      context.queryClient.ensureQueryData(settingsQuery),
    ]);
  },
  head: () => ({ meta: [{ title: "طلبك — E pic" }, { name: "robots", content: "noindex" }] }),
  component: OrderPage,
  errorComponent: () => <Page>تعذّر تحميل الطلب، أعد المحاولة.</Page>,
  notFoundComponent: () => (
    <Page>
      <p className="font-semibold">هذا الطلب غير موجود.</p>
      <Button asChild className="mt-4"><Link to="/orders">طلباتي</Link></Button>
    </Page>
  ),
});

function OrderPage() {
  const { orderId } = Route.useParams();
  const { data: order } = useSuspenseQuery(orderQuery(orderId));
  const { data: settings } = useSuspenseQuery(settingsQuery);
  const queryClient = useQueryClient();
  const startAi = useServerFn(startAiEdit);
  const retry = useMutation({
    mutationFn: () => startAi({ data: { orderId } }),
    onSuccess: (result) => {
      if (!result.ok && result.error) toast.error(result.error);
      void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
    },
    onError: () => toast.error("تعذّر بدء التعديل، حاول مرة أخرى"),
  });

  const image = order.resultUrl ?? order.previewUrl ?? order.originalUrl;
  const working = order.status === "processing" && (!order.aiStale || retry.isPending);

  return (
    <Page className="max-w-xl">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold">طلب #{order.orderNo}</h1>
          <p className="text-sm text-muted-foreground">{SERVICE_LABEL[order.service]}</p>
        </div>
        <StatusBadge status={order.status} />
      </div>

      <PrintFrame className="mx-auto mt-6 max-w-xs">
        {image && <img src={image} alt={order.previewUrl ? "صورتك بعد التعديل" : "صورتك الأصلية"} className="size-full object-cover" />}
        {working && (
          <div className="absolute inset-0 bg-primary/30">
            <div className="animate-scan absolute inset-x-0 top-0 h-1/5 bg-linear-to-b from-transparent via-flash/70 to-transparent" />
          </div>
        )}
      </PrintFrame>
      {order.previewUrl && !order.resultUrl && (
        <p className="mt-2 text-center text-xs text-muted-foreground">معاينة بعلامة مائية — تُزال بعد تأكيد الدفع.</p>
      )}

      <div className="mt-6">
        {working && (
          <Notice icon={Loader2} spin title="جارٍ تعديل صورتك" text="يستغرق ذلك نحو دقيقة. اترك الصفحة مفتوحة وستظهر النتيجة تلقائيًا." />
        )}
        {order.status === "processing" && order.aiStale && !retry.isPending && (
          <Notice icon={Clock} title="التعديل لم يكتمل" text="يبدو أن المعالجة توقفت. اضغط لإعادة المحاولة.">
            <Button className="mt-3" onClick={() => retry.mutate()}><RefreshCw /> إعادة المحاولة</Button>
          </Notice>
        )}
        {order.status === "failed" && (
          <Notice icon={XCircle} tone="bad" title="تعذّر تعديل الصورة آليًا" text="جرّب مرة أخرى، أو التقط صورة جديدة بإضاءة أوضح.">
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={retry.isPending} onClick={() => retry.mutate()}>
                {retry.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />} إعادة المحاولة
              </Button>
              <Button asChild variant="outline"><Link to="/new">صورة جديدة</Link></Button>
            </div>
          </Notice>
        )}
        {order.status === "awaiting_edit" && (
          <Notice icon={Clock} title="صورتك عند المصوّر" text="سيعدّلها بنفسه وتظهر لك هنا للمعاينة فور انتهائه." />
        )}
        {order.status === "payment_rejected" && (
          <Notice icon={XCircle} tone="bad" title="لم يُقبل إثبات الدفع" text={order.adminNote || "راجع التحويل وارفع صورة أوضح."} />
        )}
        {canSubmitPayment(order.status) && order.previewUrl && <PaymentForm order={order} settings={settings} />}
        {order.status === "payment_review" && (
          <Notice icon={Clock} title="استلمنا إثبات الدفع" text={`${DELIVERY_LABEL[order.delivery ?? "digital"]} · ${egp(order.priceTotal ?? order.priceService)} · ${order.paymentMethod ? METHOD_LABEL[order.paymentMethod] : ""}. سنراجعه ونؤكد طلبك قريبًا.`} />
        )}
        {(order.status === "paid" || order.status === "delivered") && (
          <Notice
            icon={CheckCircle2}
            tone="good"
            title={order.status === "delivered" ? "تم تسليم صورتك المطبوعة" : "تم تأكيد الدفع"}
            text={
              order.delivery === "print" && order.status === "paid"
                ? settings.pickupNote || "جارٍ تجهيز نسختك المطبوعة، وسنتواصل معك على رقمك لتسليمها."
                : "صورتك جاهزة بدون علامة مائية."
            }
          >
            {order.resultUrl && (
              <Button className="mt-3 h-11" onClick={() => void downloadFromUrl(order.resultUrl ?? "", `epic-${order.orderNo}.jpg`)}>
                <Download /> تحميل الصورة
              </Button>
            )}
          </Notice>
        )}
      </div>

      <Button asChild variant="ghost" className="mt-6"><Link to="/orders">كل طلباتي</Link></Button>
    </Page>
  );
}

function Notice(props: {
  icon: typeof Clock;
  title: string;
  text: string;
  tone?: "good" | "bad";
  spin?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("mb-4 grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl border p-4", props.tone === "bad" ? "border-destructive/40 bg-destructive/5" : props.tone === "good" ? "border-success/40 bg-success/5" : "border-border bg-card")}>
      <props.icon className={cn("mt-0.5 size-5 shrink-0", props.spin && "animate-spin", props.tone === "bad" && "text-destructive", props.tone === "good" && "text-success")} />
      <div className="min-w-0">
        <p className="font-semibold">{props.title}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{props.text}</p>
        {props.children}
      </div>
    </div>
  );
}

function PaymentForm({ order, settings }: { order: OrderDto; settings: SiteSettings }) {
  const queryClient = useQueryClient();
  const submit = useServerFn(submitPayment);
  const fileRef = useRef<HTMLInputElement>(null);
  const [delivery, setDelivery] = useState<Delivery>("digital");
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [proof, setProof] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState("");
  const [address, setAddress] = useState("");

  const methods: Array<{ value: PaymentMethod; lines: string[] }> = [];
  if (settings.vodafoneCashNumber) methods.push({ value: "vodafone_cash", lines: [settings.vodafoneCashNumber] });
  if (settings.instapayHandle) methods.push({ value: "instapay", lines: [settings.instapayHandle] });
  if (settings.bankAccount) methods.push({ value: "bank", lines: [settings.bankName, settings.bankAccount, settings.bankHolder].filter(Boolean) });
  const selected = methods.find((m) => m.value === method);
  const total = orderTotal(order.priceService, settings.pricePrint, delivery);

  const send = useMutation({
    mutationFn: () => {
      if (!method || !proof) throw new Error("missing");
      return submit({ data: { orderId: order.id, delivery, method, proof, recipientName, address } });
    },
    onSuccess: (result) => {
      if (!result.ok) return void toast.error(result.error);
      toast.success("تم إرسال إثبات الدفع");
      void queryClient.invalidateQueries({ queryKey: ["order", order.id] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: () => toast.error("تعذّر الإرسال، حاول مرة أخرى"),
  });

  const printReady = delivery === "digital" || (recipientName.trim().length > 1 && address.trim().length > 3);

  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">أعجبتك؟ اطلب نسختك</h2>

      <h3 className="mt-4 text-sm font-semibold text-muted-foreground">كيف تريد استلامها؟</h3>
      <div role="radiogroup" aria-label="طريقة الاستلام" className="mt-2 grid grid-cols-2 gap-3">
        {([
          { value: "digital", icon: Smartphone, price: order.priceService },
          { value: "print", icon: Printer, price: order.priceService + settings.pricePrint },
        ] as const).map((option) => (
          <button key={option.value} type="button" role="radio" aria-checked={delivery === option.value} onClick={() => setDelivery(option.value)}
            className={cn("cursor-pointer rounded-lg border-2 p-3 text-start", delivery === option.value ? "border-primary bg-accent" : "border-border")}>
            <option.icon className="size-5 text-primary" />
            <span className="mt-2 block font-semibold">{DELIVERY_LABEL[option.value]}</span>
            <span className="block text-sm text-muted-foreground">{egp(option.price)}</span>
          </button>
        ))}
      </div>

      {delivery === "print" && (
        <div className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="recipient">اسم المستلم</Label>
            <Input id="recipient" value={recipientName} maxLength={80} onChange={(e) => setRecipientName(e.target.value)} className="h-11" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="address">عنوان الاستلام</Label>
            <Textarea id="address" value={address} maxLength={400} rows={2} onChange={(e) => setAddress(e.target.value)} />
          </div>
        </div>
      )}

      <h3 className="mt-5 text-sm font-semibold text-muted-foreground">حوّل {egp(total)} عبر</h3>
      {methods.length === 0 ? (
        <p className="mt-2 rounded-lg bg-muted p-3 text-sm text-muted-foreground">بيانات الدفع ستُضاف قريبًا. عُد لاحقًا لإتمام الطلب.</p>
      ) : (
        <div role="radiogroup" aria-label="طريقة الدفع" className="mt-2 grid gap-2">
          {methods.map((m) => (
            <button key={m.value} type="button" role="radio" aria-checked={method === m.value} onClick={() => setMethod(m.value)}
              className={cn("cursor-pointer rounded-lg border-2 px-3 py-2.5 text-start", method === m.value ? "border-primary bg-accent" : "border-border")}>
              <span className="font-semibold">{METHOD_LABEL[m.value]}</span>
            </button>
          ))}
        </div>
      )}
      {selected && (
        <div className="mt-3 rounded-lg bg-muted p-3 text-sm">
          <p className="text-muted-foreground">حوّل المبلغ إلى:</p>
          {selected.lines.map((line) => (
            <p key={line} dir="auto" className="mt-1 font-display text-base font-semibold select-all">{line}</p>
          ))}
        </div>
      )}

      <h3 className="mt-5 text-sm font-semibold text-muted-foreground">ارفع صورة التحويل</h3>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void fileToJpegDataUrl(file, 1600, 0.8).then(setProof).catch(() => toast.error("تعذّر قراءة الصورة"));
      }} />
      <div className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        {proof && <img src={proof} alt="صورة التحويل" className="h-20 w-14 shrink-0 rounded-sm object-cover ring-1 ring-border" />}
        <Button variant="outline" className="h-11" onClick={() => fileRef.current?.click()}>
          <ImageUp /> {proof ? "تغيير الصورة" : "اختر صورة التحويل"}
        </Button>
      </div>

      <Button className="mt-5 h-12 w-full text-base" disabled={!method || !proof || !printReady || send.isPending} onClick={() => send.mutate()}>
        {send.isPending && <Loader2 className="animate-spin" />} إرسال إثبات الدفع · {egp(total)}
      </Button>
    </section>
  );
}
