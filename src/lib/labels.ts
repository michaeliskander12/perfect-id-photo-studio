import type { Delivery, OrderStatus, PaymentMethod, Service } from "./pricing";

export const BRAND = "E pic";

export const SERVICE_LABEL: Record<Service, string> = {
  ai: "تعديل فوري بالذكاء الاصطناعي",
  manual: "تعديل يدوي من المصوّر",
};

export const DELIVERY_LABEL: Record<Delivery, string> = {
  digital: "نسخة رقمية",
  print: "نسخة مطبوعة",
};

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  vodafone_cash: "Vodafone Cash",
  instapay: "InstaPay",
  bank: "تحويل بنكي",
};

export const STATUS_LABEL: Record<OrderStatus, string> = {
  processing: "جارٍ التعديل",
  failed: "تعذّر التعديل",
  awaiting_edit: "عند المصوّر",
  ready: "جاهزة للمعاينة",
  payment_review: "الدفع قيد المراجعة",
  payment_rejected: "الدفع مرفوض",
  paid: "تم الدفع",
  delivered: "تم التسليم",
};

export type StatusTone = "wait" | "action" | "good" | "bad";

export const STATUS_TONE: Record<OrderStatus, StatusTone> = {
  processing: "wait",
  failed: "bad",
  awaiting_edit: "wait",
  ready: "action",
  payment_review: "wait",
  payment_rejected: "bad",
  paid: "good",
  delivered: "good",
};

export function egp(amount: number): string {
  return `${amount.toLocaleString("ar-EG")} ج.م`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
