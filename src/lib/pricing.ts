export type Service = "ai" | "manual";
export type Delivery = "digital" | "print";
export type PaymentMethod = "vodafone_cash" | "instapay" | "bank";

export type OrderStatus =
  | "processing"
  | "failed"
  | "awaiting_edit"
  | "ready"
  | "payment_review"
  | "payment_rejected"
  | "paid"
  | "delivered";

export interface Prices {
  priceAi: number;
  priceManual: number;
  pricePrint: number;
}

export function servicePrice(prices: Prices, service: Service): number {
  return service === "ai" ? prices.priceAi : prices.priceManual;
}

/** The printed copy is charged on top of the editing service; the digital copy adds nothing. */
export function orderTotal(servicePriceEgp: number, pricePrint: number, delivery: Delivery): number {
  return servicePriceEgp + (delivery === "print" ? pricePrint : 0);
}

/** The clean photo is released only after the admin accepts the payment. */
export function canDownloadResult(status: OrderStatus): boolean {
  return status === "paid" || status === "delivered";
}

export function canSubmitPayment(status: OrderStatus): boolean {
  return status === "ready" || status === "payment_rejected";
}
