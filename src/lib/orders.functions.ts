import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizePhone, phoneToEmail } from "./phone";

const imageInput = z.string().min(100).max(9_000_000);

export const getPublicSettings = createServerFn({ method: "GET" }).handler(async () => {
  const { loadSettings } = await import("./orders.server");
  return loadSettings();
});

/** Creates a customer account for a phone number. The account is ready to sign in straight away. */
export const registerCustomer = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        phone: z.string().min(8).max(30),
        password: z.string().min(6).max(72),
        fullName: z.string().trim().min(2).max(80),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const phone = normalizePhone(data.phone);
    if (!phone) return { ok: false, error: "اكتب رقم موبايل مصري صحيح (11 رقمًا يبدأ بـ 01)" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await supabaseAdmin.from("profiles").select("id").eq("phone", phone).maybeSingle();
    if (existing) return { ok: false, error: "هذا الرقم مسجّل بالفعل، سجّل الدخول" };
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: phoneToEmail(phone),
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName, phone },
    });
    if (error || !created.user) {
      const exists = /already|registered|exists/i.test(error?.message ?? "");
      if (!exists) console.error("[auth] createUser failed", error?.message);
      return { ok: false, error: exists ? "هذا الرقم مسجّل بالفعل، سجّل الدخول" : "تعذّر إنشاء الحساب، حاول مرة أخرى" };
    }
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .insert({ id: created.user.id, phone, full_name: data.fullName });
    if (profileError) {
      console.error("[auth] profile insert failed", profileError.message);
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      return { ok: false, error: "تعذّر إنشاء الحساب، حاول مرة أخرى" };
    }
    return { ok: true };
  });

export const createOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        service: z.enum(["ai", "manual"]),
        image: imageInput,
        note: z.string().trim().max(500).default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { createOrder: create } = await import("./orders.server");
    const id = await create({ userId: context.userId, service: data.service, image: data.image, note: data.note });
    return { id };
  });

export const startAiEdit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { getOwnedOrder, runAiEdit } = await import("./orders.server");
    const row = await getOwnedOrder(data.orderId, context.userId);
    if (!row) return { ok: false, error: "الطلب غير موجود" };
    return runAiEdit(row);
  });

export const listMyOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { toCustomerDtos } = await import("./orders.server");
    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error("تعذّر تحميل الطلبات");
    return toCustomerDtos(data ?? []);
  });

export const getMyOrder = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { getOwnedOrder, toCustomerDtos } = await import("./orders.server");
    const row = await getOwnedOrder(data.orderId, context.userId);
    if (!row) return null;
    const [dto] = await toCustomerDtos([row]);
    return dto ?? null;
  });

export const submitPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        orderId: z.string(),
        delivery: z.enum(["digital", "print"]),
        method: z.enum(["vodafone_cash", "instapay", "bank"]),
        proof: imageInput,
        recipientName: z.string().max(80).default(""),
        address: z.string().max(400).default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const { getOwnedOrder, submitPayment: submit } = await import("./orders.server");
    const row = await getOwnedOrder(data.orderId, context.userId);
    if (!row) return { ok: false, error: "الطلب غير موجود" };
    try {
      await submit(row, data);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "تعذّر إرسال الدفع" };
    }
  });
