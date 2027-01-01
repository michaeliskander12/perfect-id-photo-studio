import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Camera, Printer, Smartphone, Sparkles, Wand2 } from "lucide-react";
import { Page, PrintFrame } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { egp } from "@/lib/labels";
import { settingsQuery, TIPS } from "@/lib/queries";
import { SAMPLE_AFTER_URL, SAMPLE_BEFORE_URL } from "@/lib/samples";

const TITLE = "E pic — صورة 4×6 بخلفية بيضاء من موبايلك";
const DESCRIPTION = "صوّر نفسك من الموبايل واستلم صورة 4×6 بخلفية بيضاء خلال دقائق، نسخة رقمية أو مطبوعة.";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
  errorComponent: () => <Page>تعذّر تحميل الصفحة، أعد المحاولة.</Page>,
  notFoundComponent: () => <Page>الصفحة غير موجودة.</Page>,
});

function Index() {
  const { data: settings } = useSuspenseQuery(settingsQuery);
  const { session, phone } = useAuth();
  const start = session && phone ? "/new" : "/auth";

  return (
    <Page className="max-w-5xl">
      <section className="paper-grid -mx-4 grid items-center gap-10 px-4 py-8 md:grid-cols-2 md:py-14">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-flash px-3 py-1 text-xs font-medium text-flash-foreground">
            <Camera className="size-3.5" /> استوديو صغير في جيبك
          </p>
          <h1 className="mt-4 text-4xl font-bold leading-tight text-balance md:text-5xl">
            صورة 4×6 بخلفية بيضاء، من موبايلك
          </h1>
          <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
            صوّر نفسك داخل إطار الوجه، واختر التعديل الفوري بالذكاء الاصطناعي أو التعديل اليدوي من المصوّر. شاهد النتيجة
            أولًا، وادفع فقط إن أعجبتك.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 px-6 text-base">
              <Link to={start}>ابدأ التصوير</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 px-6 text-base">
              <a href="#how">كيف يعمل؟</a>
            </Button>
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-sm items-end justify-center gap-4" dir="ltr">
          <figure className="w-[42%] -rotate-3">
            <PrintFrame>
              <img src={SAMPLE_BEFORE_URL} alt="صورة سيلفي عادية قبل التعديل" width={640} height={960} fetchPriority="high" className="size-full object-cover" />
            </PrintFrame>
            <figcaption className="mt-2 text-center text-xs text-muted-foreground">قبل</figcaption>
          </figure>
          <figure className="w-[54%] rotate-2">
            <PrintFrame>
              <img src={SAMPLE_AFTER_URL} alt="نفس الصورة بخلفية بيضاء بعد التعديل" width={640} height={960} fetchPriority="high" className="size-full object-cover" />
            </PrintFrame>
            <figcaption className="mt-2 text-center text-xs text-muted-foreground">بعد</figcaption>
          </figure>
        </div>
      </section>

      <section id="how" className="scroll-mt-20 py-8">
        <h2 className="text-2xl font-semibold">ثلاث خطوات</h2>
        <ol className="mt-5 grid gap-4 md:grid-cols-3">
          {[
            { icon: Smartphone, title: "صوّر", text: "التقط صورتك بالكاميرا مع إطار يساعدك على ضبط الوجه، أو ارفع صورة جاهزة." },
            { icon: Wand2, title: "شاهد النتيجة", text: "تظهر لك الصورة بخلفية بيضاء وعليها علامة مائية للمعاينة." },
            { icon: Printer, title: "ادفع واستلم", text: "حوّل المبلغ وارفع صورة التحويل، وبعد الموافقة تستلمها رقمية أو مطبوعة." },
          ].map((step, i) => (
            <li key={step.title} className="rounded-xl border border-border bg-card p-5">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-full bg-primary font-display text-sm font-semibold text-primary-foreground">
                  {(i + 1).toLocaleString("ar-EG")}
                </span>
                <step.icon className="size-5 text-muted-foreground" />
              </div>
              <h3 className="mt-3 text-lg font-semibold">{step.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="py-8">
        <h2 className="text-2xl font-semibold">الأسعار</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <PriceCard icon={Sparkles} title="تعديل فوري بالذكاء الاصطناعي" price={settings.priceAi} text="النتيجة خلال دقيقة تقريبًا." />
          <PriceCard icon={Wand2} title="تعديل يدوي من المصوّر" price={settings.priceManual} text="يعدّلها المصوّر بنفسه ويرسلها لك." />
          <PriceCard icon={Printer} title="نسخة مطبوعة" price={settings.pricePrint} prefix="+" text="تُضاف على سعر التعديل لمن يريد الصورة مطبوعة." />
        </div>
      </section>

      <section className="py-8">
        <h2 className="text-2xl font-semibold">نصائح لصورة ممتازة</h2>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {TIPS.map((tip) => (
            <li key={tip.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl border border-border bg-card p-4">
              <tip.icon className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <h3 className="font-semibold">{tip.title}</h3>
                <p className="text-sm text-muted-foreground">{tip.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <Button asChild size="lg" className="mt-8 h-12 w-full text-base sm:w-auto sm:px-10">
          <Link to={start}>ابدأ التصوير الآن</Link>
        </Button>
      </section>
    </Page>
  );
}

function PriceCard(props: { icon: typeof Sparkles; title: string; price: number; text: string; prefix?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <props.icon className="size-5 text-primary" />
      <h3 className="mt-3 font-semibold">{props.title}</h3>
      <p className="mt-1 font-display text-3xl font-bold">
        {props.prefix}
        {egp(props.price)}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{props.text}</p>
    </div>
  );
}
