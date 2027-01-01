import { Link } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { BRAND, STATUS_LABEL, STATUS_TONE, type StatusTone } from "@/lib/labels";
import type { OrderStatus } from "@/lib/pricing";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-display text-lg font-semibold", className)} dir="ltr">
      <svg viewBox="0 0 64 64" className="size-8" aria-hidden="true">
        <rect width="64" height="64" rx="14" className="fill-primary" />
        <path
          d="M14 22v-6a2 2 0 0 1 2-2h6M42 14h6a2 2 0 0 1 2 2v6M50 42v6a2 2 0 0 1-2 2h-6M22 50h-6a2 2 0 0 1-2-2v-6"
          fill="none"
          className="stroke-flash"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M40 24H26v16h14M26 32h11"
          fill="none"
          className="stroke-primary-foreground"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {BRAND}
    </span>
  );
}

export function SiteHeader() {
  const { session, loading, phone, signOut } = useAuth();
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
        <Link to="/" aria-label={`${BRAND} — الرئيسية`}>
          <Logo />
        </Link>
        <nav className="flex items-center gap-1">
          {loading ? null : session ? (
            <>
              <Button asChild variant="ghost" size="sm">
                {phone ? <Link to="/orders">طلباتي</Link> : <Link to="/admin">لوحة التحكم</Link>}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => void signOut()} aria-label="تسجيل الخروج">
                <LogOut className="size-4" />
                <span className="max-sm:hidden" dir="ltr">
                  {phone ?? "خروج"}
                </span>
              </Button>
            </>
          ) : (
            <Button asChild size="sm" variant="outline">
              <Link to="/auth">دخول</Link>
            </Button>
          )}
        </nav>
      </div>
    </header>
  );
}

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="min-h-dvh bg-background">
      <SiteHeader />
      <main className={cn("mx-auto max-w-3xl px-4 pb-16 pt-6", className)}>{children}</main>
    </div>
  );
}

const TONE_CLASS: Record<StatusTone, string> = {
  wait: "bg-secondary text-secondary-foreground",
  action: "bg-flash text-flash-foreground",
  good: "bg-success text-success-foreground",
  bad: "bg-destructive text-destructive-foreground",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium",
        TONE_CLASS[STATUS_TONE[status]],
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

/** A 4x6 print: white border, soft shadow, crop marks at the corners. */
export function PrintFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative rounded-md bg-card p-2 shadow-print ring-1 ring-border", className)}>
      <div className="relative aspect-[2/3] overflow-hidden rounded-sm bg-muted">{children}</div>
    </div>
  );
}
