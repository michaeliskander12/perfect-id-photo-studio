import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canonicalEmail } from "./phone";

type AuthContext = {
  supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => PromiseLike<{ data: boolean | null }> };
  userId: string;
};

async function assertAdmin(context: AuthContext): Promise<void> {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (data !== true) throw new Error("غير مصرّح");
}

/** Called after Google sign-in: grants the admin role when the verified Google address is on the allowlist. */
export const claimAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ isAdmin: boolean }> => {
    const { data: already } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (already === true) return { isAdmin: true };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Read the account from the auth server rather than trusting token fields.
    const { data: account } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    const user = account.user;
    const viaGoogle = (user?.identities ?? []).some((identity) => identity.provider === "google");
    if (!user?.email || !user.email_confirmed_at || !viaGoogle) return { isAdmin: false };
    const { data: allowed } = await supabaseAdmin
      .from("admin_emails")
      .select("email")
      .eq("email", canonicalEmail(user.email))
      .maybeSingle();
    if (!allowed) return { isAdmin: false };
    const { error } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: context.userId, role: "admin" }, { onConflict: "user_id,role" });
    if (error) {
      console.error("[admin] role grant failed", error.message);
      return { isAdmin: false };
    }
    return { isAdmin: true };
  });

const TABS = {
  payments: ["payment_review"],
  edits: ["awaiting_edit", "failed"],
  print: ["paid"],
  all: null,
} as const;

export const adminListOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tab: z.enum(["payments", "edits", "print", "all"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { toAdminDtos } = await import("./orders.server");
    let query = supabaseAdmin.from("orders").select("*").order("created_at", { ascending: false }).limit(60);
    const statuses = TABS[data.tab];
    if (statuses) query = query.in("status", [...statuses]);
    if (data.tab === "print") query = query.eq("delivery", "print");
    const count = (statusList: string[], printOnly = false) => {
      let q = supabaseAdmin.from("orders").select("id", { count: "exact", head: true }).in("status", statusList);
      if (printOnly) q = q.eq("delivery", "print");
      return q;
    };
    const [rows, payments, edits, print] = await Promise.all([
      query,
      count(["payment_review"]),
      count(["awaiting_edit", "failed"]),
      count(["paid"], true),
    ]);
    if (rows.error) throw new Error("تعذّر تحميل الطلبات");
    return {
      orders: await toAdminDtos(rows.data ?? []),
      counts: { payments: payments.count ?? 0, edits: edits.count ?? 0, print: print.count ?? 0 },
    };
  });

export const adminUploadResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string(), image: z.string().min(100).max(9_000_000) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    await assertAdmin(context);
    const { getAnyOrder, saveAdminResult } = await import("./orders.server");
    const row = await getAnyOrder(data.orderId);
    if (!row) return { ok: false, error: "الطلب غير موجود" };
    try {
      await saveAdminResult(row, data.image);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "تعذّر رفع الصورة" };
    }
  });

export const adminReviewPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ orderId: z.string().uuid(), approve: z.boolean(), note: z.string().trim().max(300).default("") }).parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: updated, error } = await supabaseAdmin
      .from("orders")
      .update(
        data.approve
          ? { status: "paid", paid_at: new Date().toISOString(), admin_note: "" }
          : { status: "payment_rejected", admin_note: data.note },
      )
      .eq("id", data.orderId)
      .eq("status", "payment_review")
      .select("id");
    if (error) return { ok: false, error: "تعذّر حفظ القرار" };
    if (!updated || updated.length === 0) return { ok: false, error: "هذا الطلب لم يعد بانتظار المراجعة" };
    return { ok: true };
  });

export const adminMarkDelivered = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: updated, error } = await supabaseAdmin
      .from("orders")
      .update({ status: "delivered", delivered_at: new Date().toISOString() })
      .eq("id", data.orderId)
      .eq("status", "paid")
      .eq("delivery", "print")
      .select("id");
    if (error || !updated || updated.length === 0) return { ok: false, error: "تعذّر تحديث الطلب" };
    return { ok: true };
  });

const money = z.number().int().min(0).max(100000);
const text = z.string().trim().max(200);

export const adminUpdateSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        priceAi: money,
        priceManual: money,
        pricePrint: money,
        vodafoneCashNumber: text,
        instapayHandle: text,
        bankName: text,
        bankAccount: text,
        bankHolder: text,
        pickupNote: z.string().trim().max(400),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("settings")
      .update({
        price_ai: data.priceAi,
        price_manual: data.priceManual,
        price_print: data.pricePrint,
        vodafone_cash_number: data.vodafoneCashNumber,
        instapay_handle: data.instapayHandle,
        bank_name: data.bankName,
        bank_account: data.bankAccount,
        bank_holder: data.bankHolder,
        pickup_note: data.pickupNote,
      })
      .eq("id", true);
    if (error) return { ok: false, error: "تعذّر حفظ الإعدادات" };
    return { ok: true };
  });
