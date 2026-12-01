import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, useEffect, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  ShoppingBag,
  Trash2,
  MapPin,
  ShieldCheck,
  ClipboardList,
  CheckCircle2,
} from "lucide-react";
import { Shell, Quantity, foodImage } from "./storefront";
import { Field } from "./auth";
import {
  accountOptions,
  catalogOptions,
  ordersOptions,
  setCart,
  placeOrder,
  updateProfile,
  changeOwnPassword,
} from "./data";
import { paymentAvailability, startPayment, verifyPayment } from "./payments.functions";
import { money, steps } from "./rules";
type CashfreeWindow = Window & {
  Cashfree?: (config: { mode: "sandbox" | "production" }) => {
    checkout: (config: { paymentSessionId: string; redirectTarget: "_self" }) => Promise<unknown>;
  };
};
export async function launchPayment(
  order: string,
  start: ReturnType<typeof useServerFn<typeof startPayment>>,
) {
  const result = await start({ data: { order } });
  if (result.paid || !result.session) {
    return { alreadyPaid: true as const };
  }
  const win = window as CashfreeWindow;
  if (!win.Cashfree)
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Unable to load payment checkout"));
      document.head.appendChild(script);
    });
  if (!win.Cashfree) throw new Error("Payment checkout unavailable");
  await win
    .Cashfree({ mode: result.mode })
    .checkout({ paymentSessionId: result.session, redirectTarget: "_self" });
  return { alreadyPaid: false as const };
}
export function Checkout() {
  const { data: acc } = useSuspenseQuery(accountOptions);
  const { data: cat } = useSuspenseQuery(catalogOptions);
  const { data: pay } = useSuspenseQuery({
    queryKey: ["payment-availability"],
    queryFn: () => paymentAvailability(),
  });
  const [method, setMethod] = useState<"COD" | "ONLINE">("COD");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<string | null>(null);
  const cache = useQueryClient();
  const nav = useNavigate();
  const update = useServerFn(setCart);
  const place = useServerFn(placeOrder);
  const start = useServerFn(startPayment);
  const total = acc.cart.reduce((s, c) => s + c.quantity * Number(c.products?.price ?? 0), 0);
  const change = async (id: string, quantity: number) => {
    setBusy(true);
    try {
      await update({ data: { product: id, quantity } });
      await cache.invalidateQueries({ queryKey: ["account"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Cart update failed");
    } finally {
      setBusy(false);
    }
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      const request = key ?? crypto.randomUUID();
      setKey(request);
      const order =
        pendingOrder ??
        (await place({
          data: {
            request,
            method,
            delivery: {
              name: String(f.get("name")),
              phone: String(f.get("phone")),
              hostel: String(f.get("hostel")),
              room: String(f.get("room")),
              instructions: String(f.get("instructions") ?? ""),
            },
          },
        }));
      setPendingOrder(order);
      await cache.invalidateQueries({ queryKey: ["account"] });
      await cache.invalidateQueries({ queryKey: ["orders"] });
      if (method === "ONLINE") {
        try {
          const paymentResult = await launchPayment(order, start);
          if (paymentResult.alreadyPaid) {
            toast.success("Payment verified. Your order is confirmed.");
            await cache.invalidateQueries({ queryKey: ["orders"] });
            await nav({ to: "/orders" });
          }
        } catch (payErr) {
          toast.error(
            payErr instanceof Error
              ? `${payErr.message} You can retry payment from My Orders.`
              : "Payment could not start. Retry from My Orders.",
          );
          await nav({ to: "/orders" });
        }
      } else {
        toast.success("Order placed! Your bowl is on its way.");
        await nav({ to: "/orders" });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order could not be placed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell>
      <div className="page-width py-10">
        <p className="eyebrow text-primary mb-2">Almost time to eat</p>
        <h1 className="section-title mb-7">Your order</h1>
        {!acc.cart.length && !pendingOrder ? (
          <div className="empty-state">
            <ShoppingBag className="mx-auto mb-4" size={40} />
            <h2 className="text-xl text-foreground mb-2">Your cart is waiting for a bowl.</h2>
            <Button onClick={() => nav({ to: "/menu" })}>Explore menu</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="grid md:grid-cols-[1fr_370px] gap-8">
            <div className="space-y-6">
              <section>
                <h2 className="text-xl mb-4">In your cart</h2>
                {acc.cart.map((c) => (
                  <div key={c.product_id} className="flex gap-4 border-b py-4 items-center">
                    <img
                      src={cat.products.find((p) => p.id === c.product_id)?.image_url || foodImage}
                      width={90}
                      height={90}
                      alt={c.products?.name ?? "Meal"}
                      className="size-20 rounded-md object-cover object-right"
                    />
                    <div className="flex-1">
                      <h3>{c.products?.name}</h3>
                      <p className="text-sm text-muted-foreground">
                        {money(c.products?.price ?? 0)}
                      </p>
                      <div className="mt-2">
                        <Quantity value={c.quantity} onChange={(v) => change(c.product_id, v)} />
                      </div>
                    </div>
                    <div className="text-right">
                      <strong>{money(c.quantity * Number(c.products?.price ?? 0))}</strong>
                      <Button
                        disabled={busy}
                        variant="ghost"
                        size="icon"
                        onClick={() => change(c.product_id, 0)}
                        aria-label="Remove item"
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                ))}
              </section>
              <section>
                <h2 className="flex gap-2 text-xl mb-5">
                  <MapPin className="text-primary" />
                  Delivery details
                </h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field name="name" label="Customer name" defaultValue={acc.profile.full_name} />
                  <Field
                    name="phone"
                    label="Phone number"
                    type="tel"
                    defaultValue={acc.profile.phone}
                  />
                  <Field name="hostel" label="Hostel name" defaultValue={acc.profile.hostel_name} />
                  <Field name="room" label="Room number" defaultValue={acc.profile.room_number} />
                </div>
                <label className="field mt-4">
                  Delivery instructions (optional)
                  <textarea
                    name="instructions"
                    maxLength={500}
                    placeholder="Anything we should know?"
                  />
                </label>
              </section>
            </div>
            <aside className="panel self-start">
              <h2 className="text-xl mb-5">Bill details</h2>
              <div className="flex justify-between text-sm mb-3">
                <span>Item subtotal</span>
                <span>{money(total)}</span>
              </div>
              <div className="flex justify-between text-sm mb-4">
                <span>Room-door delivery</span>
                <span className="text-success">Free</span>
              </div>
              <div className="border-t pt-4 flex justify-between font-semibold text-xl">
                <span>Total</span>
                <span>{money(total)}</span>
              </div>
              <h3 className="mt-7 mb-3">Payment method</h3>
              <label className="flex gap-3 items-center border rounded-md p-3 mb-3 text-sm">
                <input
                  type="radio"
                  name="payment"
                  checked={method === "COD"}
                  onChange={() => setMethod("COD")}
                />
                Cash on delivery
              </label>
              <label className="flex gap-3 items-center border rounded-md p-3 text-sm">
                <input
                  type="radio"
                  name="payment"
                  checked={method === "ONLINE"}
                  disabled={!pay.available}
                  onChange={() => setMethod("ONLINE")}
                />
                Pay online · UPI
              </label>
              {!pay.available && (
                <p className="text-xs text-muted-foreground mt-2">
                  Online payments are awaiting Cashfree credentials.
                </p>
              )}
              {error && (
                <p className="text-destructive text-sm mt-4" role="alert">
                  {error}
                </p>
              )}
              <Button
                type="submit"
                size="lg"
                disabled={busy || !cat.settings.accepting_orders}
                className="w-full mt-6"
              >
                {busy
                  ? "Placing your order…"
                  : pendingOrder
                    ? "Retry payment"
                    : method === "COD"
                      ? `Place order · ${money(total)}`
                      : `Pay now · ${money(total)}`}
              </Button>
              <p className="text-xs text-muted-foreground mt-4 flex gap-2">
                <ShieldCheck size={16} />
                No hidden charges. Freshly prepared for you.
              </p>
            </aside>
          </form>
        )}
      </div>
    </Shell>
  );
}
export function Orders() {
  const [page, setPage] = useState(0);
  const { data } = useSuspenseQuery(ordersOptions(page));
  const cache = useQueryClient();
  const verify = useServerFn(verifyPayment);
  const start = useServerFn(startPayment);
  const [busy, setBusy] = useState<string | null>(null);
  const check = async (id: string) => {
    setBusy(id);
    try {
      const result = await verify({ data: { order: id } });
      toast[result.paid ? "success" : "info"](
        result.paid
          ? "Payment verified. Your order is confirmed."
          : result.failed
            ? "Payment failed. You can retry safely."
            : "Payment is still pending. We will update it after verification.",
      );
      await cache.invalidateQueries({ queryKey: ["orders"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Verification unavailable");
    } finally {
      setBusy(null);
    }
  };
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("payment_order");
    if (!id) return;
    window.history.replaceState(null, "", window.location.pathname);
    const existing = data.orders.find((o) => o.id === id);
    if (existing?.payment_status === "PAID") {
      toast.success("Payment verified. Your order is confirmed.");
      return;
    }
    void check(id);
  }, []);
  return (
    <Shell>
      <div className="page-width py-10">
        <p className="eyebrow text-primary mb-2">From our kitchen to your room</p>
        <h1 className="section-title mb-7">My orders</h1>
        {data.orders.length === 0 ? (
          <div className="empty-state">
            <ClipboardList size={42} className="mx-auto mb-4" />
            <h2 className="text-xl text-foreground">No orders yet.</h2>
            <p className="text-sm mt-2">Your first comfort bowl is waiting on the menu.</p>
          </div>
        ) : (
          <div className="grid lg:grid-cols-2 gap-5">
            {data.orders.map((o) => (
              <article key={o.id} className="panel">
                <div className="flex justify-between gap-3">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      #{o.id.slice(0, 8).toUpperCase()} ·{" "}
                      {new Date(o.created_at).toLocaleString("en-IN")}
                    </p>
                    <h2 className="text-xl mt-2">
                      {o.order_items.map((i) => `${i.quantity} × ${i.product_name}`).join(", ")}
                    </h2>
                  </div>
                  <span className="pill self-start">{o.order_status}</span>
                </div>
                <div className="flex justify-between mt-4 border-b pb-4">
                  <strong>{money(o.total_amount)}</strong>
                  <span
                    className={
                      "text-xs " + (o.payment_status === "PAID" ? "text-success" : "text-primary")
                    }
                  >
                    {o.payment_method === "COD" ? "Cash on delivery" : "Online UPI"} ·{" "}
                    {o.payment_status.replaceAll("_", " ")}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground my-4 flex gap-2">
                  <MapPin size={14} />
                  {o.hostel_name}, room {o.room_number}
                </p>
                {o.order_status !== "Cancelled" && (
                  <div className="status-track">
                    {steps.map((s, i) => (
                      <span
                        className={
                          "status-step " +
                          (i <= steps.indexOf(o.order_status) ||
                          (o.order_status === "Payment Verified" && i === 0)
                            ? "done"
                            : "")
                        }
                        key={s}
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                )}
                {o.payment_method === "ONLINE" &&
                  o.payment_status !== "PAID" &&
                  o.order_status !== "Cancelled" && (
                    <div className="flex gap-2 mt-4">
                      <Button
                        disabled={busy === o.id}
                        variant="outline"
                        onClick={() => check(o.id)}
                      >
                        Check payment
                      </Button>
                      <Button
                        disabled={busy === o.id}
                        onClick={async () => {
                          setBusy(o.id);
                          try {
                            const paymentResult = await launchPayment(o.id, start);
                            if (paymentResult.alreadyPaid) {
                              toast.success("Payment verified. Your order is confirmed.");
                              await cache.invalidateQueries({ queryKey: ["orders"] });
                            }
                          } catch (e) {
                            toast.error(e instanceof Error ? e.message : "Payment unavailable");
                          } finally {
                            setBusy(null);
                          }
                        }}
                      >
                        Pay now
                      </Button>
                    </div>
                  )}
                {o.order_status_history.length > 0 && (
                  <details className="mt-4 text-xs text-muted-foreground">
                    <summary className="cursor-pointer">Order updates</summary>
                    <ul className="space-y-2 mt-3">
                      {[...o.order_status_history]
                        .sort((a, b) => a.created_at.localeCompare(b.created_at))
                        .map((h) => (
                          <li key={h.id}>
                            {h.new_status} · {new Date(h.created_at).toLocaleString("en-IN")}
                          </li>
                        ))}
                    </ul>
                  </details>
                )}
              </article>
            ))}
          </div>
        )}
        <div className="flex justify-center gap-3 mt-6">
          <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span className="self-center text-sm">Page {page + 1}</span>
          <Button
            variant="outline"
            disabled={(page + 1) * 30 >= data.count}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </Shell>
  );
}
export function Profile() {
  const { data } = useSuspenseQuery(accountOptions);
  const [busy, setBusy] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const cache = useQueryClient();
  const saveProfile = useServerFn(updateProfile);
  const changePwd = useServerFn(changeOwnPassword);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      await saveProfile({
        data: {
          name: String(f.get("name")),
          phone: String(f.get("phone")),
          hostel: String(f.get("hostel")),
          room: String(f.get("room")),
        },
      });
      toast.success("Profile updated");
      await cache.invalidateQueries({ queryKey: ["account"] });
      await cache.invalidateQueries({ queryKey: ["session"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to update profile");
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const currentPassword = String(f.get("currentPassword") ?? "");
    const newPassword = String(f.get("newPassword") ?? "");
    const confirmPassword = String(f.get("confirmPassword") ?? "");
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }
    setPwdBusy(true);
    try {
      await changePwd({ data: { currentPassword, newPassword } });
      form.reset();
      toast.success("Password updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to update password");
    } finally {
      setPwdBusy(false);
    }
  };

  return (
    <Shell>
      <div className="page-width max-w-2xl py-10 space-y-10">
        <div>
          <p className="eyebrow text-primary mb-2">Make yourself at home</p>
          <h1 className="section-title mb-7">My profile</h1>
          <div className="flex gap-3 items-center border-b pb-6 mb-6">
            <CheckCircle2 className="text-success" />
            <div>
              <strong>{data.profile.full_name || "Your account"}</strong>
              <p className="text-sm text-muted-foreground">{data.profile.email}</p>
            </div>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Full name" name="name" defaultValue={data.profile.full_name} />
            <Field label="Phone number" name="phone" type="tel" defaultValue={data.profile.phone} />
            <div className="grid grid-cols-2 gap-4">
              <Field label="Hostel name" name="hostel" defaultValue={data.profile.hostel_name} />
              <Field label="Room number" name="room" defaultValue={data.profile.room_number} />
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save profile"}
            </Button>
          </form>
        </div>

        <div className="panel">
          <h2 className="text-xl mb-1">Change password</h2>
          <p className="text-xs text-muted-foreground mb-5">
            Keep your account secure with a password of at least 6 characters.
          </p>
          <form onSubmit={submitPassword} className="space-y-4">
            <Field label="Current password" name="currentPassword" type="password" />
            <Field label="New password" name="newPassword" type="password" />
            <Field label="Confirm new password" name="confirmPassword" type="password" />
            <Button type="submit" variant="outline" disabled={pwdBusy}>
              {pwdBusy ? "Updating…" : "Update password"}
            </Button>
          </form>
        </div>
      </div>
    </Shell>
  );
}
