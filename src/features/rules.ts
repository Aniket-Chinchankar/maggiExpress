export const money = (amount: number) =>
  `₹${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const steps = [
  "Order Placed",
  "Accepted",
  "Preparing",
  "Ready",
  "Out for Delivery",
  "Delivered",
];
export function matchesPayment(
  order: { id: string; total_amount: number; payment_method: string },
  payment: {
    order_id: string;
    payment_amount: number;
    payment_currency: string;
    payment_status: string;
  },
) {
  return (
    order.payment_method === "ONLINE" &&
    payment.order_id === order.id &&
    Number(payment.payment_amount) === Number(order.total_amount) &&
    payment.payment_currency === "INR" &&
    payment.payment_status === "SUCCESS"
  );
}
export const collectedRevenue = (orders: { total_amount: number; payment_status: string }[]) =>
  orders.reduce((sum, o) => sum + (o.payment_status === "PAID" ? Number(o.total_amount) : 0), 0);
export const plateTotal = (price: number, quantity: number) => price * quantity;
export function csvCell(value: unknown) {
  const str = String(value ?? "");
  return '"' + (/^[=+@-]/.test(str) ? "'" + str : str).replaceAll('"', '""') + '"';
}
