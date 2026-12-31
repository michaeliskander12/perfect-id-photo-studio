// Server-only order logic. Every caller has already verified who is asking; this module uses the admin client.
import { editImage, GatewayError } from "@lovable.dev/ai-gateway";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { base64ToBytes, buildDeliverables, isJpeg, isPng } from "./image.server";
import {
  canDownloadResult,
  canSubmitPayment,
  orderTotal,
  type Delivery,
  type OrderStatus,
  type PaymentMethod,
  type Service,
} from "./pricing";

const BUCKET = "photos";
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
const AI_STALE_MS = 4 * 60 * 1000;

type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
type SettingsRow = Database["public"]["Tables"]["settings"]["Row"];

export interface SiteSettings {
  priceAi: number;
  priceManual: number;
  pricePrint: number;
  vodafoneCashNumber: string;
  instapayHandle: string;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  pickupNote: string;
}

export interface OrderDto {
  id: string;
  orderNo: number;
  service: Service;
  status: OrderStatus;
  delivery: Delivery | null;
  priceService: number;
  priceTotal: number | null;
  paymentMethod: PaymentMethod | null;
  customerNote: string;
  adminNote: string;
  recipientName: string;
  address: string;
  createdAt: string;
  aiStale: boolean;
  originalUrl: string | null;
  previewUrl: string | null;
  resultUrl: string | null;
}

export interface AdminOrderDto extends OrderDto {
  customerName: string;
  customerPhone: string;
  proofUrl: string | null;
  paymentSubmittedAt: string | null;
}

export function toSettings(row: SettingsRow): SiteSettings {
  return {
    priceAi: row.price_ai,
    priceManual: row.price_manual,
    pricePrint: row.price_print,
    vodafoneCashNumber: row.vodafone_cash_number,
    instapayHandle: row.instapay_handle,
    bankName: row.bank_name,
    bankAccount: row.bank_account,
    bankHolder: row.bank_holder,
    pickupNote: row.pickup_note,
  };
}

export async function loadSettings(): Promise<SiteSettings> {
  const { data, error } = await supabaseAdmin.from("settings").select("*").limit(1).maybeSingle();
  if (error || !data) throw new Error("تعذّر تحميل الإعدادات");
  return toSettings(data);
}

/** Accepts a data URL or bare base64 and returns the bytes of a JPEG or PNG. */
export function readImageUpload(input: string): { bytes: Uint8Array; contentType: "image/jpeg" | "image/png" } {
  const comma = input.indexOf(",");
  const base64 = input.startsWith("data:") && comma > 0 ? input.slice(comma + 1) : input;
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(base64);
  } catch {
    throw new Error("الصورة غير صالحة");
  }
  if (bytes.length > MAX_UPLOAD_BYTES) throw new Error("حجم الصورة كبير جدًا");
  if (isJpeg(bytes)) return { bytes, contentType: "image/jpeg" };
  if (isPng(bytes)) return { bytes, contentType: "image/png" };
  throw new Error("الصورة يجب أن تكون JPG أو PNG");
}

async function upload(path: string, bytes: Uint8Array, contentType: string): Promise<void> {
  const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: true });
  if (error) {
    console.error("[storage] upload failed", path, error.message);
    throw new Error("تعذّر حفظ الصورة، حاول مرة أخرى");
  }
}

// Signed links must use the address the browser can reach, which may differ from the server-side one.
function browserUrl(url: string): string {
  const serverBase = process.env["SUPABASE_URL"]?.replace(/\/+$/, "");
  const publicBase = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined)?.replace(/\/+$/, "");
  if (serverBase && publicBase && serverBase !== publicBase && url.startsWith(serverBase)) {
    return publicBase + url.slice(serverBase.length);
  }
  return url;
}

async function signMany(paths: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (paths.length === 0) return map;
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUrls(paths, 60 * 60);
  if (error || !data) {
    console.error("[storage] signing failed", error?.message);
    return map;
  }
  for (const item of data) {
    if (item.path && item.signedUrl) map.set(item.path, browserUrl(item.signedUrl));
  }
  return map;
}

function isAiStale(row: OrderRow): boolean {
  if (row.status !== "processing") return false;
  if (!row.ai_started_at) return true;
  return Date.now() - new Date(row.ai_started_at).getTime() > AI_STALE_MS;
}

function baseDto(row: OrderRow, urls: Map<string, string>, includeResult: boolean): OrderDto {
  const status = row.status as OrderStatus;
  return {
    id: row.id,
    orderNo: row.order_no,
    service: row.service as Service,
    status,
    delivery: row.delivery as Delivery | null,
    priceService: row.price_service,
    priceTotal: row.price_total,
    paymentMethod: row.payment_method as PaymentMethod | null,
    customerNote: row.customer_note,
    adminNote: row.admin_note,
    recipientName: row.recipient_name,
    address: row.address,
    createdAt: row.created_at,
    aiStale: isAiStale(row),
    originalUrl: urls.get(row.original_path) ?? null,
    previewUrl: row.preview_path ? (urls.get(row.preview_path) ?? null) : null,
    resultUrl: includeResult && row.result_path ? (urls.get(row.result_path) ?? null) : null,
  };
}

/** Customer view: the clean result link exists only once the payment is accepted. */
export async function toCustomerDtos(rows: OrderRow[]): Promise<OrderDto[]> {
  const paths: string[] = [];
  for (const row of rows) {
    paths.push(row.original_path);
    if (row.preview_path) paths.push(row.preview_path);
    if (row.result_path && canDownloadResult(row.status as OrderStatus)) paths.push(row.result_path);
  }
  const urls = await signMany(paths);
  return rows.map((row) => baseDto(row, urls, canDownloadResult(row.status as OrderStatus)));
}

export async function toAdminDtos(rows: OrderRow[]): Promise<AdminOrderDto[]> {
  const paths: string[] = [];
  for (const row of rows) {
    paths.push(row.original_path);
    if (row.preview_path) paths.push(row.preview_path);
    if (row.result_path) paths.push(row.result_path);
    if (row.payment_proof_path) paths.push(row.payment_proof_path);
  }
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const [urls, profiles] = await Promise.all([
    signMany(paths),
    userIds.length
      ? supabaseAdmin.from("profiles").select("id, phone, full_name").in("id", userIds)
      : Promise.resolve({ data: [] as Array<{ id: string; phone: string; full_name: string }> }),
  ]);
  const byUser = new Map((profiles.data ?? []).map((p) => [p.id, p]));
  return rows.map((row) => {
    const profile = byUser.get(row.user_id);
    return {
      ...baseDto(row, urls, true),
      customerName: profile?.full_name ?? "",
      customerPhone: profile?.phone ?? "",
      proofUrl: row.payment_proof_path ? (urls.get(row.payment_proof_path) ?? null) : null,
      paymentSubmittedAt: row.payment_submitted_at,
    };
  });
}

export async function getOwnedOrder(orderId: string, userId: string): Promise<OrderRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const { data } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("user_id", userId)
    .maybeSingle();
  return data;
}

export async function getAnyOrder(orderId: string): Promise<OrderRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const { data } = await supabaseAdmin.from("orders").select("*").eq("id", orderId).maybeSingle();
  return data;
}

export async function createOrder(input: {
  userId: string;
  service: Service;
  image: string;
  note: string;
}): Promise<string> {
  const { bytes, contentType } = readImageUpload(input.image);
  const settings = await loadSettings();
  const id = crypto.randomUUID();
  const ext = contentType === "image/png" ? "png" : "jpg";
  const originalPath = `${input.userId}/${id}/original.${ext}`;
  await upload(originalPath, bytes, contentType);
  const { error } = await supabaseAdmin.from("orders").insert({
    id,
    user_id: input.userId,
    service: input.service,
    status: input.service === "ai" ? "processing" : "awaiting_edit",
    original_path: originalPath,
    customer_note: input.note,
    price_service: input.service === "ai" ? settings.priceAi : settings.priceManual,
  });
  if (error) {
    console.error("[orders] insert failed", error.message);
    throw new Error("تعذّر إنشاء الطلب، حاول مرة أخرى");
  }
  return id;
}

/** Stores the clean 4x6 result and its watermarked preview, then marks the order ready when it was waiting for a result. */
async function saveResult(row: OrderRow, source: Uint8Array): Promise<void> {
  const { final, preview } = buildDeliverables(source);
  const stamp = Date.now();
  const resultPath = `${row.user_id}/${row.id}/result-${stamp}.jpg`;
  const previewPath = `${row.user_id}/${row.id}/preview-${stamp}.jpg`;
  await Promise.all([upload(resultPath, final, "image/jpeg"), upload(previewPath, preview, "image/jpeg")]);
  const waiting = row.status === "processing" || row.status === "failed" || row.status === "awaiting_edit";
  const { error } = await supabaseAdmin
    .from("orders")
    .update({
      result_path: resultPath,
      preview_path: previewPath,
      ...(waiting ? { status: "ready", admin_note: "" } : {}),
    })
    .eq("id", row.id);
  if (error) throw new Error("تعذّر حفظ النتيجة");
}

const AI_PROMPT =
  "Turn this photo into an official ID / passport style photo. Replace the entire background with a pure, evenly lit, solid white backdrop (#FFFFFF) with no shadows, gradients or objects. Keep the person's face, identity, expression, hair, skin tone and clothing exactly as they are: no beautification, no reshaping, no change of age. Keep the head and shoulders centred and fully visible, facing the camera, with natural even lighting on the face and clean edges around the hair.";

/** Runs the AI edit for an order its owner asked for. Only one run at a time per order. */
export async function runAiEdit(row: OrderRow): Promise<{ ok: boolean; error?: string }> {
  if (row.service !== "ai") return { ok: false, error: "هذا الطلب ليس للتعديل الآلي" };
  if (row.status !== "failed" && !isAiStale(row)) {
    return row.status === "processing" ? { ok: true } : { ok: false, error: "تمت معالجة الصورة بالفعل" };
  }
  // Claim the run so two tabs cannot both start (and bill) it.
  let claim = supabaseAdmin
    .from("orders")
    .update({ status: "processing", ai_started_at: new Date().toISOString(), admin_note: "" })
    .eq("id", row.id)
    .eq("status", row.status);
  claim = row.ai_started_at ? claim.eq("ai_started_at", row.ai_started_at) : claim.is("ai_started_at", null);
  const { data: claimed } = await claim.select("id");
  if (!claimed || claimed.length === 0) return { ok: true };

  try {
    const { data: file, error: downloadError } = await supabaseAdmin.storage.from(BUCKET).download(row.original_path);
    if (downloadError || !file) throw new Error("original missing");
    const response = await editImage({
      model: "openai/gpt-image-2.5-sunburst",
      image: new File([await file.arrayBuffer()], "photo.jpg", { type: file.type || "image/jpeg" }),
      prompt: AI_PROMPT,
      size: "1024x1536",
      quality: "high",
      n: 1,
    });
    const first = response.data?.[0];
    let bytes: Uint8Array | null = null;
    if (first?.b64_json) bytes = base64ToBytes(first.b64_json);
    else if (first && "url" in first && typeof first.url === "string") {
      bytes = new Uint8Array(await (await fetch(first.url)).arrayBuffer());
    }
    if (!bytes) throw new Error("empty AI response");
    await saveResult({ ...row, status: "processing" }, bytes);
    return { ok: true };
  } catch (error) {
    const detail = error instanceof GatewayError ? `${error.code} ${error.httpStatus ?? ""}` : String(error);
    console.error("[ai] edit failed", row.id, detail);
    await supabaseAdmin.from("orders").update({ status: "failed" }).eq("id", row.id).eq("status", "processing");
    return { ok: false, error: "تعذّر تعديل الصورة آليًا. يمكنك إعادة المحاولة." };
  }
}

export async function saveAdminResult(row: OrderRow, image: string): Promise<void> {
  const status = row.status as OrderStatus;
  if (status === "paid" || status === "delivered" || status === "payment_review") {
    throw new Error("لا يمكن تغيير الصورة بعد إرسال الدفع");
  }
  const { bytes } = readImageUpload(image);
  await saveResult(row, bytes);
}

export async function submitPayment(
  row: OrderRow,
  input: { delivery: Delivery; method: PaymentMethod; proof: string; recipientName: string; address: string },
): Promise<void> {
  if (!canSubmitPayment(row.status as OrderStatus) || !row.preview_path) {
    throw new Error("لا يمكن إرسال الدفع لهذا الطلب الآن");
  }
  if (input.delivery === "print" && (!input.recipientName.trim() || !input.address.trim())) {
    throw new Error("اكتب اسم المستلم والعنوان لاستلام النسخة المطبوعة");
  }
  const { bytes, contentType } = readImageUpload(input.proof);
  const settings = await loadSettings();
  const ext = contentType === "image/png" ? "png" : "jpg";
  const proofPath = `${row.user_id}/${row.id}/payment-${Date.now()}.${ext}`;
  await upload(proofPath, bytes, contentType);
  const { error } = await supabaseAdmin
    .from("orders")
    .update({
      status: "payment_review",
      delivery: input.delivery,
      payment_method: input.method,
      payment_proof_path: proofPath,
      payment_submitted_at: new Date().toISOString(),
      price_total: orderTotal(row.price_service, settings.pricePrint, input.delivery),
      recipient_name: input.delivery === "print" ? input.recipientName.trim() : "",
      address: input.delivery === "print" ? input.address.trim() : "",
      admin_note: "",
    })
    .eq("id", row.id)
    .in("status", ["ready", "payment_rejected"]);
  if (error) throw new Error("تعذّر إرسال الدفع، حاول مرة أخرى");
}
