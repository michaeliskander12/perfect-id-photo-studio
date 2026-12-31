import { describe, expect, it } from "vitest";
import { canonicalEmail, normalizePhone, phoneToEmail, emailToPhone } from "@/lib/phone";
import { canDownloadResult, canSubmitPayment, orderTotal, servicePrice } from "@/lib/pricing";

describe("phone sign-in", () => {
  it("accepts Egyptian mobile numbers in their common spellings", () => {
    expect(normalizePhone("01012345678")).toBe("01012345678");
    expect(normalizePhone("+20 101 234 5678")).toBe("01012345678");
    expect(normalizePhone("٠١١٢٣٤٥٦٧٨٩")).toBe("01123456789");
  });
  it("rejects numbers that are not Egyptian mobiles", () => {
    expect(normalizePhone("0223456789")).toBeNull();
    expect(normalizePhone("0101234567")).toBeNull();
    expect(normalizePhone("01312345678")).toBeNull();
  });
  it("maps a phone to one account and back", () => {
    expect(emailToPhone(phoneToEmail("01012345678"))).toBe("01012345678");
    expect(emailToPhone("someone@gmail.com")).toBeNull();
  });
});

describe("admin Gmail", () => {
  it("matches the owner's address however it is typed", () => {
    expect(canonicalEmail("Michaeliskander. photography@gmail.com")).toBe(
      "michaeliskanderphotography@gmail.com",
    );
    expect(canonicalEmail("michaeliskander.photography@gmail.com")).toBe(
      "michaeliskanderphotography@gmail.com",
    );
    expect(canonicalEmail("other@gmail.com")).not.toBe("michaeliskanderphotography@gmail.com");
  });
});

describe("pricing", () => {
  const prices = { priceAi: 30, priceManual: 50, pricePrint: 40 };
  it("each service has its own price", () => {
    expect(servicePrice(prices, "ai")).toBe(30);
    expect(servicePrice(prices, "manual")).toBe(50);
  });
  it("a printed copy adds the print price, a digital copy adds nothing", () => {
    expect(orderTotal(30, 40, "digital")).toBe(30);
    expect(orderTotal(30, 40, "print")).toBe(70);
  });
});

describe("order rules", () => {
  it("releases the clean photo only after the admin accepts the payment", () => {
    expect(canDownloadResult("ready")).toBe(false);
    expect(canDownloadResult("payment_review")).toBe(false);
    expect(canDownloadResult("payment_rejected")).toBe(false);
    expect(canDownloadResult("paid")).toBe(true);
    expect(canDownloadResult("delivered")).toBe(true);
  });
  it("takes a payment screenshot only when a result is ready or the last one was rejected", () => {
    expect(canSubmitPayment("ready")).toBe(true);
    expect(canSubmitPayment("payment_rejected")).toBe(true);
    expect(canSubmitPayment("processing")).toBe(false);
    expect(canSubmitPayment("payment_review")).toBe(false);
    expect(canSubmitPayment("paid")).toBe(false);
  });
});
