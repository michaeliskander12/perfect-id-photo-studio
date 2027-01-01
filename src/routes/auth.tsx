import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { registerCustomer } from "@/lib/orders.functions";
import { normalizePhone, phoneToEmail } from "@/lib/phone";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "تسجيل الدخول — E pic" },
      { name: "description", content: "سجّل برقم موبايلك لتبدأ تصوير صورتك 4×6." },
      { property: "og:title", content: "تسجيل الدخول — E pic" },
      { property: "og:description", content: "سجّل برقم موبايلك لتبدأ تصوير صورتك 4×6." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

const PHONE_ERROR = "اكتب رقم موبايل مصري صحيح (11 رقمًا يبدأ بـ 01)";

function AuthPage() {
  const navigate = useNavigate();
  const { session, loading, phone: signedInPhone } = useAuth();
  const register = useServerFn(registerCustomer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");

  // Already signed in (or just back from Google): go to the right home.
  useEffect(() => {
    if (loading || !session) return;
    void navigate({ to: signedInPhone ? "/orders" : "/admin", replace: true });
  }, [loading, session, signedInPhone, navigate]);

  async function signIn(normalized: string) {
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: phoneToEmail(normalized),
      password,
    });
    if (signInError) {
      setError("رقم الموبايل أو كلمة السر غير صحيحة");
      return false;
    }
    return true;
  }

  async function onSubmit(event: FormEvent, mode: "in" | "up") {
    event.preventDefault();
    setError("");
    const normalized = normalizePhone(phone);
    if (!normalized) return setError(PHONE_ERROR);
    if (password.length < 6) return setError("كلمة السر 6 أحرف على الأقل");
    setBusy(true);
    try {
      if (mode === "up") {
        if (fullName.trim().length < 2) return setError("اكتب اسمك");
        const result = await register({ data: { phone: normalized, password, fullName } });
        if (!result.ok) return setError(result.error);
      }
      if (await signIn(normalized)) {
        if (mode === "up") toast.success("تم إنشاء حسابك");
        await navigate({ to: mode === "up" ? "/new" : "/orders", replace: true });
      }
    } catch {
      setError("حدث خطأ، حاول مرة أخرى");
    } finally {
      setBusy(false);
    }
  }

  async function adminGoogle() {
    setError("");
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: `${window.location.origin}/auth`,
      extraParams: { prompt: "select_account" },
    });
    if (result.error) setError("تعذّر الدخول بحساب Google");
  }

  const fields = (mode: "in" | "up") => (
    <form onSubmit={(e) => void onSubmit(e, mode)} className="mt-5 space-y-4" noValidate>
      {mode === "up" && (
        <div className="space-y-1.5">
          <Label htmlFor="name">الاسم</Label>
          <Input id="name" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" className="h-11" />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor={`phone-${mode}`}>رقم الموبايل</Label>
        <Input id={`phone-${mode}`} dir="ltr" inputMode="tel" autoComplete="tel" placeholder="01xxxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11 text-left" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`password-${mode}`}>كلمة السر</Label>
        <Input id={`password-${mode}`} dir="ltr" type="password" autoComplete={mode === "up" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} className="h-11 text-left" />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy} className="h-11 w-full text-base">
        {busy && <Loader2 className="animate-spin" />}
        {mode === "up" ? "إنشاء حساب" : "دخول"}
      </Button>
    </form>
  );

  return (
    <Page className="max-w-md">
      <h1 className="mt-4 text-3xl font-bold">أهلًا بك</h1>
      <p className="mt-2 text-sm text-muted-foreground">سجّل برقم موبايلك لتتابع صورك وطلباتك.</p>
      <Tabs defaultValue="in" className="mt-6" dir="rtl" onValueChange={() => setError("")}>
        <TabsList className="grid h-11 w-full grid-cols-2">
          <TabsTrigger value="in" className="h-9">لديّ حساب</TabsTrigger>
          <TabsTrigger value="up" className="h-9">حساب جديد</TabsTrigger>
        </TabsList>
        <TabsContent value="in">{fields("in")}</TabsContent>
        <TabsContent value="up">{fields("up")}</TabsContent>
      </Tabs>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        نسيت كلمة السر؟ تواصل مع المصوّر ليعيد ضبطها لك.
      </p>

      <div className="mt-10 border-t border-border pt-6">
        <p className="mb-3 text-xs text-muted-foreground">للمدير فقط</p>
        <button
          type="button"
          onClick={() => void adminGoogle()}
          className="inline-flex h-10 cursor-pointer items-center rounded-md border border-[#747775] bg-[#FFFFFF] pe-3 ps-3 text-sm font-medium text-[#1F1F1F]"
          dir="ltr"
        >
          <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" className="me-2.5">
            <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
            <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
          </svg>
          <span dir="rtl">تسجيل الدخول باستخدام Google</span>
        </button>
      </div>
    </Page>
  );
}
