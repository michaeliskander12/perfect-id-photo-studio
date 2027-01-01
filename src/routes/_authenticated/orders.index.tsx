import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Camera, ChevronLeft } from "lucide-react";
import { Page, StatusBadge } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { egp, formatDate, SERVICE_LABEL } from "@/lib/labels";
import { listMyOrders } from "@/lib/orders.functions";

const ordersQuery = queryOptions({ queryKey: ["orders"], queryFn: () => listMyOrders(), refetchInterval: 20_000 });

export const Route = createFileRoute("/_authenticated/orders/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(ordersQuery),
  head: () => ({ meta: [{ title: "طلباتي — E pic" }, { name: "robots", content: "noindex" }] }),
  component: Orders,
  errorComponent: () => <Page>تعذّر تحميل طلباتك، أعد المحاولة.</Page>,
  notFoundComponent: () => <Page>الصفحة غير موجودة.</Page>,
});

function Orders() {
  const { data: orders } = useSuspenseQuery(ordersQuery);
  return (
    <Page>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">طلباتي</h1>
        <Button asChild>
          <Link to="/new"><Camera /> صورة جديدة</Link>
        </Button>
      </div>
      {orders.length === 0 ? (
        <div className="mt-10 rounded-xl border border-dashed border-border p-8 text-center">
          <p className="font-semibold">لا توجد طلبات بعد</p>
          <p className="mt-1 text-sm text-muted-foreground">التقط صورتك الأولى وستظهر هنا.</p>
          <Button asChild className="mt-5"><Link to="/new">ابدأ التصوير</Link></Button>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {orders.map((order) => (
            <li key={order.id}>
              <Link to="/orders/$orderId" params={{ orderId: order.id }} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:bg-accent">
                <span className="block aspect-[2/3] w-14 shrink-0 overflow-hidden rounded-sm bg-muted">
                  {(order.previewUrl ?? order.originalUrl) && (
                    <img src={order.previewUrl ?? order.originalUrl ?? ""} alt="" loading="lazy" className="size-full object-cover" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">طلب #{order.orderNo} · {SERVICE_LABEL[order.service]}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{formatDate(order.createdAt)} · {egp(order.priceTotal ?? order.priceService)}</span>
                  <span className="mt-2 block"><StatusBadge status={order.status} /></span>
                </span>
                <ChevronLeft className="size-5 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
