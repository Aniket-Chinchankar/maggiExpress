import { describe, it, expect } from "vitest";
import { matchesPayment, collectedRevenue, plateTotal } from "./rules";
import { validSignature } from "./cashfree.server";
import { createHmac } from "node:crypto";
describe("Maggi Express business rules", () => {
  it("charges ₹150 for one plate", () => expect(plateTotal(150, 1)).toBe(150));
  it("charges ₹300 for two plates", () => expect(plateTotal(150, 2)).toBe(300));
  it("charges ₹450 for three plates with no hidden charges", () =>
    expect(plateTotal(150, 3)).toBe(450));
  it("excludes pending online and uncollected COD from revenue", () =>
    expect(
      collectedRevenue([
        { total_amount: 150, payment_status: "PAID" },
        { total_amount: 300, payment_status: "PENDING" },
        { total_amount: 450, payment_status: "PAYMENT_DUE" },
      ]),
    ).toBe(150));
  const o = { id: "order-a", total_amount: 150, payment_method: "ONLINE" };
  const p = {
    order_id: "order-a",
    payment_amount: 150,
    payment_currency: "INR",
    payment_status: "SUCCESS",
  };
  it("accepts exact successful online payment", () => expect(matchesPayment(o, p)).toBe(true));
  it("rejects incorrect order IDs", () =>
    expect(matchesPayment(o, { ...p, order_id: "order-b" })).toBe(false));
  it("rejects incorrect amounts", () =>
    expect(matchesPayment(o, { ...p, payment_amount: 149 })).toBe(false));
  it("rejects non-INR payments", () =>
    expect(matchesPayment(o, { ...p, payment_currency: "USD" })).toBe(false));
  it("rejects failed payments", () =>
    expect(matchesPayment(o, { ...p, payment_status: "FAILED" })).toBe(false));
  it("keeps pending payments unpaid", () =>
    expect(matchesPayment(o, { ...p, payment_status: "PENDING" })).toBe(false));
  it("never verifies COD through online callbacks", () =>
    expect(matchesPayment({ ...o, payment_method: "COD" }, p)).toBe(false));
  it("verifies signed raw Cashfree webhook payloads", () => {
    const secret = "test-only-key";
    const raw = '{"amount":150}';
    const ts = "1234";
    const sig = createHmac("sha256", secret)
      .update(ts + raw)
      .digest("base64");
    expect(validSignature(raw, ts, sig, secret)).toBe(true);
    expect(validSignature(raw + " ", ts, sig, secret)).toBe(false);
  });
  it("rejects missing and forged signatures", () => {
    expect(validSignature("{}", "123", null, "test")).toBe(false);
    expect(validSignature("{}", "123", "forged", "test")).toBe(false);
  });
});
