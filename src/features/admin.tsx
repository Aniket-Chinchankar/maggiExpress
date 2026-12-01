import { useState, type FormEvent } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Phone,
  Download,
  Plus,
  ClipboardList,
  KeyRound,
  Database,
  ShieldCheck,
  Trash2,
  Copy,
  RefreshCw,
  FileText,
  UserPlus,
} from "lucide-react";
import { Shell, foodImage } from "./storefront";
import { Field } from "./auth";
import {
  catalogOptions,
  ordersOptions,
  adminAction,
  adminCreateWalkInOrder,
  saveProduct,
  saveBusinessSettings,
  report,
  customers,
  paymentRecords,
  getAdminRecordsPage,
  changeOwnPassword,
  adminResetUserPassword,
  adminCreateCustomer,
  adminAddBusinessRecord,
  adminDeleteBusinessRecord,
  type ProductRecord,
} from "./data";
import { paymentAvailability } from "./payments.functions";
import { money, csvCell } from "./rules";

async function compressImageFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Invalid image file"));
    el.src = dataUrl;
  });
  const maxWidth = 800;
  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

function ProductForm({ product, onDone }: { product?: ProductRecord; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const cache = useQueryClient();
  const save = useServerFn(saveProduct);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      const typedUrl = String(f.get("imageUrl") ?? "").trim();
      let image_url: string | null =
        typedUrl || product?.storage_path || product?.image_url || null;
      if (image) {
        image_url = await compressImageFile(image);
      }
      const price = Number(f.get("price"));
      if (!Number.isFinite(price) || price <= 0) throw new Error("Enter a valid price");

      await save({
        data: {
          ...(product ? { id: product.id } : {}),
          name: String(f.get("name")),
          price,
          description: String(f.get("description")),
          category: String(f.get("category")),
          is_available: f.get("available") === "on",
          image_url,
        },
      });
      await cache.invalidateQueries({ queryKey: ["catalog"] });
      toast.success("Menu updated");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to save product");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="panel space-y-4">
      <h2 className="text-xl">{product ? "Edit " + product.name : "Add a product"}</h2>
      <Field name="name" label="Product name" defaultValue={product?.name ?? ""} />
      <div className="grid grid-cols-2 gap-4">
        <label className="field">
          Price (₹)
          <input
            name="price"
            type="number"
            min="0.01"
            step="0.01"
            required
            defaultValue={product?.price ?? 150}
          />
        </label>
        <Field label="Category" name="category" defaultValue={product?.category ?? "Maggi"} />
      </div>
      <label className="field">
        Description
        <textarea required name="description" defaultValue={product?.description ?? ""} />
      </label>
      <label className="field">
        Product photo (upload)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setImage(e.target.files?.[0] ?? null)}
        />
      </label>
      <Field
        label="Or image URL (https://..., optional)"
        name="imageUrl"
        required={false}
        defaultValue={product?.image_url?.startsWith("https://") ? product.image_url : ""}
      />
      <label className="flex gap-2 text-sm">
        <input type="checkbox" name="available" defaultChecked={product?.is_available ?? true} />
        Available to order
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save product"}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function AdminProducts() {
  const { data } = useSuspenseQuery(catalogOptions);
  const [edit, setEdit] = useState<ProductRecord | null | undefined>(undefined);
  return (
    <AdminPage title="Products" subtitle="Your menu, freshly managed.">
      <Button onClick={() => setEdit(null)} className="mb-6">
        <Plus />
        Add product
      </Button>
      {edit !== undefined ? (
        <ProductForm {...(edit ? { product: edit } : {})} onDone={() => setEdit(undefined)} />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {data.products.map((p) => (
            <div className="product-card" key={p.id}>
              <img
                src={p.image_url || foodImage}
                loading="lazy"
                className="product-image"
                width={350}
                height={230}
                alt={p.name}
              />
              <div className="p-5">
                <h2 className="text-xl">{p.name}</h2>
                <p className="text-sm text-muted-foreground mt-2">{p.description}</p>
                <div className="flex justify-between mt-4">
                  <strong>{money(p.price)}</strong>
                  <span className="pill">{p.is_available ? "Available" : "Unavailable"}</span>
                </div>
                <Button variant="outline" className="w-full mt-4" onClick={() => setEdit(p)}>
                  Edit product
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AdminPage>
  );
}

export function AdminPage({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <Shell admin>
      <div className="page-width py-9">
        <p className="eyebrow text-primary mb-2">Maggi Express · administration</p>
        <h1 className="section-title">{title}</h1>
        <p className="text-sm text-muted-foreground mt-2 mb-7">{subtitle}</p>
        {children}
      </div>
    </Shell>
  );
}

const nextStatus: Record<string, string> = {
  "Order Placed": "Accepted",
  "Payment Verified": "Accepted",
  Accepted: "Preparing",
  Preparing: "Ready",
  Ready: "Out for Delivery",
  "Out for Delivery": "Delivered",
};

const labels: Record<string, string> = {
  Accepted: "Accept order",
  Preparing: "Start preparing",
  Ready: "Mark ready",
  "Out for Delivery": "Send for delivery",
  Delivered: "Mark delivered",
};

export function AdminOrders() {
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState("All");
  const [showWalkIn, setShowWalkIn] = useState(false);
  const [walkInBusy, setWalkInBusy] = useState(false);
  const { data } = useSuspenseQuery(ordersOptions(page, true));
  const { data: cat } = useSuspenseQuery(catalogOptions);
  const action = useServerFn(adminAction);
  const createWalkIn = useServerFn(adminCreateWalkInOrder);
  const cache = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const change = async (id: string, value: string) => {
    if (
      value === "cash" &&
      !window.confirm("Confirm that cash has actually been collected for this order?")
    )
      return;
    if (
      value === "Cancelled" &&
      !window.confirm("Cancel this order? Paid orders may require a refund in Cashfree.")
    )
      return;
    setBusy(id);
    try {
      await action({ data: { order: id, action: value } });
      await cache.invalidateQueries({ queryKey: ["orders"] });
      await cache.invalidateQueries({ queryKey: ["report"] });
      toast.success("Order updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to update");
    } finally {
      setBusy(null);
    }
  };

  const submitWalkIn = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setWalkInBusy(true);
    try {
      await createWalkIn({
        data: {
          productId: String(f.get("productId")),
          quantity: Number(f.get("quantity")),
          name: String(f.get("name")),
          phone: String(f.get("phone")),
          hostel: String(f.get("hostel")),
          room: String(f.get("room")),
          instructions: String(f.get("instructions") ?? ""),
          paidCash: f.get("paidCash") === "on",
        },
      });
      await cache.invalidateQueries({ queryKey: ["orders"] });
      await cache.invalidateQueries({ queryKey: ["report"] });
      await cache.invalidateQueries({ queryKey: ["admin-records"] });
      form.reset();
      setShowWalkIn(false);
      toast.success("Walk-in / phone order added");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to add order");
    } finally {
      setWalkInBusy(false);
    }
  };

  return (
    <AdminPage title="Orders" subtitle="Live kitchen updates, refreshed every 20 seconds.">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex gap-2 flex-wrap">
          {["All", "Active", "Delivered", "Cancelled"].map((f) => (
            <Button
              key={f}
              variant={f === filter ? "default" : "outline"}
              onClick={() => setFilter(f)}
            >
              {f}
            </Button>
          ))}
        </div>
        <Button variant="outline" onClick={() => setShowWalkIn((v) => !v)}>
          <Plus />
          {showWalkIn ? "Close quick order" : "Quick walk-in / phone order"}
        </Button>
      </div>

      {showWalkIn && (
        <form onSubmit={submitWalkIn} className="panel mb-6 space-y-4">
          <h2 className="text-lg">Record a walk-in or phone order</h2>
          <div className="grid sm:grid-cols-3 gap-4">
            <label className="field sm:col-span-2">
              Menu item
              <select name="productId" required defaultValue={cat.products[0]?.id ?? ""}>
                {cat.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({money(p.price)})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Quantity
              <input name="quantity" type="number" min={1} max={50} defaultValue={1} required />
            </label>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label="Customer name" name="name" placeholder="Walk-in customer" />
            <Field label="Phone" name="phone" type="tel" defaultValue="0000000000" />
            <Field label="Hostel / Counter" name="hostel" defaultValue="Counter" />
            <Field label="Room / Token" name="room" defaultValue="Walk-in" />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="paidCash" defaultChecked />
            Cash collected right now (mark delivered &amp; paid)
          </label>
          <Button type="submit" disabled={walkInBusy || cat.products.length === 0}>
            {walkInBusy ? "Saving…" : "Save order"}
          </Button>
        </form>
      )}

      {!data.orders.length ? (
        <div className="empty-state">
          <ClipboardList className="mx-auto" size={36} />
          <p className="mt-3">No orders yet.</p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-5">
          {data.orders
            .filter(
              (o) =>
                filter === "All" ||
                (filter === "Active"
                  ? !["Delivered", "Cancelled"].includes(o.order_status)
                  : o.order_status === filter),
            )
            .map((o) => (
              <article className="panel" key={o.id}>
                <div className="flex justify-between gap-3">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      #{o.id.slice(0, 8).toUpperCase()} ·{" "}
                      {new Date(o.created_at).toLocaleString("en-IN")}
                    </p>
                    <h2 className="text-xl mt-2">{o.delivery_name}</h2>
                  </div>
                  <span className="pill self-start">{o.order_status}</span>
                </div>
                <p className="text-sm mt-3">
                  {o.order_items.map((i) => `${i.quantity} × ${i.product_name}`).join(", ")}
                </p>
                <p className="text-sm text-muted-foreground mt-2">
                  {o.hostel_name} · Room {o.room_number}
                </p>
                {o.delivery_instructions && (
                  <p className="text-xs mt-2">Note: {o.delivery_instructions}</p>
                )}
                <div className="flex justify-between my-4 border-y py-3">
                  <strong>{money(o.total_amount)}</strong>
                  <span className={o.payment_status === "PAID" ? "text-success" : "text-primary"}>
                    {o.payment_method} · {o.payment_status.replaceAll("_", " ")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline">
                    <a href={"tel:" + o.delivery_phone}>
                      <Phone />
                      Call customer
                    </a>
                  </Button>
                  {nextStatus[o.order_status] &&
                    (o.payment_method === "COD" || o.payment_status === "PAID") && (
                      <Button
                        disabled={busy === o.id}
                        onClick={() => change(o.id, nextStatus[o.order_status] ?? "")}
                      >
                        {labels[nextStatus[o.order_status] ?? ""]}
                      </Button>
                    )}
                  {o.payment_method === "COD" &&
                    o.order_status === "Delivered" &&
                    o.payment_status !== "PAID" && (
                      <Button disabled={busy === o.id} onClick={() => change(o.id, "cash")}>
                        Mark cash received
                      </Button>
                    )}
                  {!["Delivered", "Cancelled"].includes(o.order_status) && (
                    <Button
                      variant="ghost"
                      disabled={busy === o.id}
                      onClick={() => change(o.id, "Cancelled")}
                    >
                      Cancel order
                    </Button>
                  )}
                </div>
              </article>
            ))}
        </div>
      )}
      <Pagination page={page} count={data.count} setPage={setPage} />
    </AdminPage>
  );
}

function Pagination({
  page,
  count,
  setPage,
}: {
  page: number;
  count: number;
  setPage: (p: number) => void;
}) {
  return (
    <div className="flex justify-center items-center gap-3 mt-6">
      <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
        Previous
      </Button>
      <span className="text-sm">Page {page + 1}</span>
      <Button
        variant="outline"
        disabled={(page + 1) * 30 >= count}
        onClick={() => setPage(page + 1)}
      >
        Next
      </Button>
    </div>
  );
}

export function AdminCustomers() {
  const [page, setPage] = useState(0);
  const call = useServerFn(customers);
  const { data } = useSuspenseQuery({
    queryKey: ["customers", page],
    queryFn: () => call({ data: { page } }),
  });
  return (
    <AdminPage title="Customers" subtitle="Customer contact and room details.">
      {data.customers.length === 0 ? (
        <div className="empty-state">No registered customers yet.</div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.customers.map((c) => (
            <article className="panel" key={c.id}>
              <h2 className="text-lg">{c.full_name || "Customer"}</h2>
              <p className="text-xs text-muted-foreground break-all mt-2">{c.email}</p>
              <p className="text-sm mt-3">
                {c.hostel_name || "Hostel not set"} · {c.room_number || "Room not set"}
              </p>
              {c.phone && (
                <Button asChild variant="outline" className="mt-4">
                  <a href={"tel:" + c.phone}>
                    <Phone />
                    {c.phone}
                  </a>
                </Button>
              )}
            </article>
          ))}
        </div>
      )}
      <Pagination page={page} count={data.count} setPage={setPage} />
    </AdminPage>
  );
}

export function AdminReports({ payments = false }: { payments?: boolean }) {
  const [from, setFrom] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const call = useServerFn(report);
  const fromISO = new Date(from + "T00:00:00").toISOString();
  const toISO = new Date(new Date(to + "T00:00:00").getTime() + 86400000).toISOString();
  const { data: stats } = useSuspenseQuery({
    queryKey: ["report", from, to],
    queryFn: () => call({ data: { from: fromISO, to: toISO } }),
    refetchInterval: 20000,
  });
  const { data: orders } = useSuspenseQuery(ordersOptions(page, true));
  const { data: availability } = useSuspenseQuery({
    queryKey: ["payment-availability"],
    queryFn: () => paymentAvailability(),
  });
  const filtered = orders.orders.filter((o) => o.created_at >= fromISO && o.created_at < toISO);
  const exportCSV = async () => {
    setBusy(true);
    try {
      const rows: typeof orders.orders = [];
      let pageNo = 0;
      const { getOrders } = await import("./data");
      while (true) {
        const r = await getOrders({ data: { page: pageNo, admin: true } });
        rows.push(...r.orders.filter((o) => o.created_at >= fromISO && o.created_at < toISO));
        if ((pageNo + 1) * 30 >= r.count) break;
        pageNo++;
      }
      const columns = [
        "Order ID",
        "Date",
        "Customer",
        "Hostel",
        "Room",
        "Total INR",
        "Method",
        "Payment status",
        "Order status",
      ];
      const text = [
        columns.map(csvCell).join(","),
        ...rows.map((o) =>
          [
            o.id,
            o.created_at,
            o.delivery_name,
            o.hostel_name,
            o.room_number,
            o.total_amount,
            o.payment_method,
            o.payment_status,
            o.order_status,
          ]
            .map(csvCell)
            .join(","),
        ),
      ].join("\r\n");
      const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `maggi-express-${from}-${to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(false);
    }
  };
  const cards = payments
    ? [
        ["Collected revenue", money(stats["revenue"] ?? 0)],
        ["Pending COD", money(stats["due"] ?? 0)],
        ["Online orders", stats["online"] ?? 0],
        ["COD orders", stats["cod"] ?? 0],
        ["Pending payments", stats["pending_payments"] ?? 0],
        ["Cancelled orders", stats["cancelled"] ?? 0],
      ]
    : [
        ["Total orders", stats["total"] ?? 0],
        ["Today’s orders", stats["today"] ?? 0],
        ["Pending orders", stats["pending"] ?? 0],
        ["Completed orders", stats["delivered"] ?? 0],
        ["Collected revenue", money(stats["revenue"] ?? 0)],
        ["Pending payments", stats["pending_payments"] ?? 0],
      ];
  return (
    <AdminPage
      title={payments ? "Payments & reports" : "Dashboard"}
      subtitle={
        payments
          ? "Only collected cash and verified online payments count as revenue."
          : "A fresh look at your kitchen and incoming orders."
      }
    >
      <div className="flex flex-wrap gap-3 items-end mb-6">
        <label className="field">
          From
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => {
              if (e.target.value) setFrom(e.target.value);
            }}
          />
        </label>
        <label className="field">
          To
          <input
            type="date"
            value={to}
            min={from}
            onChange={(e) => {
              if (e.target.value) setTo(e.target.value);
            }}
          />
        </label>
        <Button variant="outline" disabled={busy} onClick={exportCSV}>
          <Download />
          {busy ? "Exporting…" : "Export CSV"}
        </Button>
      </div>
      <div className="stats-grid">
        {cards.map(([label, value]) => (
          <div className="stat" key={label}>
            <p className="text-xs text-muted-foreground mb-2">{label}</p>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      {payments && (
        <div className="border-y py-5 mt-6 text-sm">
          <strong>Cashfree {availability.mode === "sandbox" ? "test" : "live"} payments</strong>
          <p className="text-muted-foreground mt-1">
            {availability.available
              ? "Connected. Verify test transactions before accepting live payments."
              : "Awaiting CASHFREE_CLIENT_ID, CASHFREE_CLIENT_SECRET and CASHFREE_WEBHOOK_SECRET in your Vercel or local environment variables."}
          </p>
        </div>
      )}
      <h2 className="text-xl mt-8 mb-4">{payments ? "Payment records" : "Recent orders"}</h2>
      {filtered.length === 0 ? (
        <div className="empty-state">No orders in this date range.</div>
      ) : (
        <div className="divide-y border-y">
          {filtered.map((o) => (
            <div key={o.id} className="py-4 flex flex-wrap justify-between gap-3 text-sm">
              <div>
                <strong>{o.delivery_name}</strong>
                <p className="text-xs text-muted-foreground mt-1">
                  #{o.id.slice(0, 8)} · {new Date(o.created_at).toLocaleString("en-IN")} ·{" "}
                  {o.hostel_name}
                </p>
              </div>
              <div className="text-right">
                <strong>{money(o.total_amount)}</strong>
                <p className="text-xs text-muted-foreground">
                  {o.payment_method} · {o.payment_status.replaceAll("_", " ")} · {o.order_status}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
      <Pagination page={page} count={orders.count} setPage={setPage} />
      {payments && <PaymentTransactions />}
    </AdminPage>
  );
}

export function AdminSettings() {
  const { data } = useSuspenseQuery(catalogOptions);
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const save = useServerFn(saveBusinessSettings);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      await save({
        data: {
          business_name: String(f.get("name")),
          contact_email: String(f.get("email")),
          delivery_instructions: String(f.get("instructions")),
          accepting_orders: f.get("accepting") === "on",
        },
      });
      toast.success("Business settings saved");
      await cache.invalidateQueries({ queryKey: ["catalog"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to save settings");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminPage title="Business settings" subtitle="Keep your customers in the loop.">
      <form onSubmit={submit} className="max-w-xl space-y-5">
        <Field label="Business name" name="name" defaultValue={data.settings.business_name} />
        <Field
          label="Contact email"
          name="email"
          type="email"
          defaultValue={data.settings.contact_email}
        />
        <label className="field">
          Delivery information
          <textarea
            name="instructions"
            defaultValue={data.settings.delivery_instructions}
            required
          />
        </label>
        <label className="flex gap-3 items-center text-sm border-y py-5">
          <input type="checkbox" name="accepting" defaultChecked={data.settings.accepting_orders} />
          <span>
            <strong className="block">Accepting orders</strong>
            <span className="text-muted-foreground">Turn off to temporarily pause new orders.</span>
          </span>
        </label>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </Button>
      </form>
    </AdminPage>
  );
}

function PaymentTransactions() {
  const [page, setPage] = useState(0);
  const call = useServerFn(paymentRecords);
  const { data } = useSuspenseQuery({
    queryKey: ["payment-records", page],
    queryFn: () => call({ data: { page } }),
    refetchInterval: 20000,
  });
  return (
    <section className="mt-8">
      <h2 className="text-xl mb-4">Transaction references</h2>
      {!data.records.length ? (
        <p className="text-sm text-muted-foreground">No collected or verified transactions yet.</p>
      ) : (
        <div className="divide-y border-y">
          {data.records.map((p) => (
            <div className="py-4 flex flex-wrap justify-between gap-3 text-sm" key={p.id}>
              <div>
                <strong>
                  {p.orders?.delivery_name ?? "Customer"} · {p.provider}
                </strong>
                <p className="text-xs text-muted-foreground break-all mt-1">
                  {p.provider_payment_id ?? "Cash collected by admin"} · #{p.order_id.slice(0, 8)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(p.created_at).toLocaleString("en-IN")}
                </p>
              </div>
              <div>
                <strong>{money(p.amount)}</strong>
                <p className="text-xs">{p.payment_status}</p>
              </div>
            </div>
          ))}
        </div>
      )}
      <Pagination page={page} count={data.count} setPage={setPage} />
    </section>
  );
}

const recordTypeLabels: Record<string, string> = {
  note: "Daily Note",
  expense: "Expense",
  sale: "Cash Sale",
  stock: "Stock Purchase",
  cash_register: "Cash Register",
  password_change: "Admin Password",
  password_reset: "Password Reset",
  customer_created: "Customer Added",
};

function generateReadablePin(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "ME-";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)] ?? "2";
  }
  return out;
}

export function AdminRecords() {
  const callRecords = useServerFn(getAdminRecordsPage);
  const { data } = useSuspenseQuery({
    queryKey: ["admin-records"],
    queryFn: () => callRecords(),
  });
  const cache = useQueryClient();

  const doChangeAdminPwd = useServerFn(changeOwnPassword);
  const doResetUserPwd = useServerFn(adminResetUserPassword);
  const doCreateCustomer = useServerFn(adminCreateCustomer);
  const doAddRecord = useServerFn(adminAddBusinessRecord);
  const doDeleteRecord = useServerFn(adminDeleteBusinessRecord);

  const [pwdBusy, setPwdBusy] = useState(false);
  const [accountQuery, setAccountQuery] = useState("");
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [lastIssued, setLastIssued] = useState<{ email: string; tempPassword: string } | null>(
    null,
  );

  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [addCustomerBusy, setAddCustomerBusy] = useState(false);

  const [recordFilter, setRecordFilter] = useState<"all" | "business" | "orders" | "passwords">(
    "all",
  );
  const [recordQuery, setRecordQuery] = useState("");
  const [recordBusy, setRecordBusy] = useState(false);

  const handleAdminPasswordChange = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const currentPassword = String(f.get("currentPassword") ?? "");
    const newPassword = String(f.get("newPassword") ?? "");
    const confirmPassword = String(f.get("confirmPassword") ?? "");
    if (newPassword !== confirmPassword) {
      toast.error("New admin passwords do not match");
      return;
    }
    setPwdBusy(true);
    try {
      await doChangeAdminPwd({ data: { currentPassword, newPassword } });
      form.reset();
      await cache.invalidateQueries({ queryKey: ["admin-records"] });
      await cache.invalidateQueries({ queryKey: ["session"] });
      toast.success("Admin password changed and recorded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change admin password");
    } finally {
      setPwdBusy(false);
    }
  };

  const handleResetUserPassword = async (userId: string, email: string) => {
    if (resetPasswordValue.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    setResetBusy(true);
    try {
      await doResetUserPwd({ data: { userId, newPassword: resetPasswordValue } });
      setLastIssued({ email, tempPassword: resetPasswordValue });
      setResetTargetId(null);
      setResetPasswordValue("");
      await cache.invalidateQueries({ queryKey: ["admin-records"] });
      toast.success(`Password updated for ${email}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reset password");
    } finally {
      setResetBusy(false);
    }
  };

  const handleCreateCustomer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setAddCustomerBusy(true);
    try {
      await doCreateCustomer({
        data: {
          name: String(f.get("name")),
          email: String(f.get("email")),
          phone: String(f.get("phone")),
          hostel: String(f.get("hostel")),
          room: String(f.get("room")),
          password: String(f.get("password")),
        },
      });
      form.reset();
      setShowAddCustomer(false);
      await cache.invalidateQueries({ queryKey: ["admin-records"] });
      await cache.invalidateQueries({ queryKey: ["customers"] });
      toast.success("Customer account created");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to add customer");
    } finally {
      setAddCustomerBusy(false);
    }
  };

  const handleAddRecord = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const rawAmt = String(f.get("amount") ?? "").trim();
    const amount = rawAmt ? Number(rawAmt) : null;
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
      toast.error("Enter a valid amount");
      return;
    }
    setRecordBusy(true);
    try {
      await doAddRecord({
        data: {
          record_type: String(f.get("record_type")) as
            "note" | "expense" | "sale" | "stock" | "cash_register",
          title: String(f.get("title")),
          details: String(f.get("details") ?? ""),
          amount,
        },
      });
      form.reset();
      await cache.invalidateQueries({ queryKey: ["admin-records"] });
      toast.success("Record saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to save record");
    } finally {
      setRecordBusy(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    if (!window.confirm("Delete this manual business record?")) return;
    try {
      await doDeleteRecord({ data: { id } });
      await cache.invalidateQueries({ queryKey: ["admin-records"] });
      toast.success("Record deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to delete record");
    }
  };

  const filteredAccounts = data.accounts.filter((a) => {
    const q = accountQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      a.full_name.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q) ||
      a.phone.toLowerCase().includes(q) ||
      a.hostel_name.toLowerCase().includes(q) ||
      a.room_number.toLowerCase().includes(q)
    );
  });

  type UnifiedRecord = {
    id: string;
    category: "business" | "orders" | "passwords";
    badge: string;
    title: string;
    details: string;
    amount: number | null;
    createdAt: string;
    deletable: boolean;
  };

  const unifiedRecords: UnifiedRecord[] = [
    ...data.records.map((r) => {
      const isPasswordEvent =
        r.record_type === "password_change" || r.record_type === "password_reset";
      return {
        id: r.id,
        category: isPasswordEvent ? ("passwords" as const) : ("business" as const),
        badge: recordTypeLabels[r.record_type] ?? r.record_type,
        title: r.title,
        details: r.details,
        amount: r.amount,
        createdAt: r.created_at,
        deletable: !isPasswordEvent && r.record_type !== "customer_created",
      };
    }),
    ...data.recentOrders.map((o) => ({
      id: "order-" + o.id,
      category: "orders" as const,
      badge: `Order · ${o.order_status}`,
      title: `${o.delivery_name} (${o.hostel_name} · ${o.room_number})`,
      details: `#${o.id.slice(0, 8).toUpperCase()} · ${o.payment_method} (${o.payment_status.replaceAll("_", " ")})`,
      amount: o.total_amount,
      createdAt: o.created_at,
      deletable: false,
    })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((item) => {
      if (recordFilter !== "all" && item.category !== recordFilter) return false;
      const q = recordQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.details.toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q)
      );
    });

  const exportRecordsCsv = () => {
    const headers = ["Date", "Type", "Title", "Details", "Amount INR"];
    const csv = [
      headers.map(csvCell).join(","),
      ...unifiedRecords.map((r) =>
        [r.createdAt, r.badge, r.title, r.details, r.amount ?? ""].map(csvCell).join(","),
      ),
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `maggi-express-records-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AdminPage
      title="Records & passwords"
      subtitle="Manage your admin password, reset customer passwords, and keep daily business records in one place."
    >
      {/* Database status + Change Admin Password */}
      <div className="grid lg:grid-cols-2 gap-6 mb-8">
        <section className="panel space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow text-primary flex items-center gap-2 mb-1">
                <Database size={13} />
                Database storage
              </p>
              <h2 className="text-xl">{data.dbInfo.locationLabel}</h2>
            </div>
            <span className="pill">
              <ShieldCheck size={12} />
              Encrypted auth
            </span>
          </div>
          <p className="text-sm text-muted-foreground leading-6">
            {data.dbInfo.backend === "vercel-tmp-sqlite"
              ? "Running on temporary /tmp storage in Vercel. Add DATABASE_URL (Neon / Postgres) or TURSO_DATABASE_URL + TURSO_AUTH_TOKEN in Vercel Environment Variables so records persist across cold starts."
              : data.dbInfo.backend === "sqlite"
                ? "Running with your own local SQLite database file on disk. When deploying to Vercel, set DATABASE_URL (Neon/Postgres) or TURSO_DATABASE_URL so data stays synced in the cloud."
                : "Connected to your persistent cloud database for Vercel."}
          </p>
          <div className="border-t pt-4 text-sm space-y-1">
            <p>
              <strong>Signed-in admin:</strong> {data.adminUser.full_name} ({data.adminUser.email})
            </p>
            <p className="text-xs text-muted-foreground">
              Admin password last updated:{" "}
              {new Date(data.adminUser.password_updated_at).toLocaleString("en-IN")}
            </p>
            <p className="text-xs text-muted-foreground">
              Total accounts: {data.accounts.length} · Saved records: {data.records.length}
            </p>
          </div>
        </section>

        <section className="panel">
          <p className="eyebrow text-primary flex items-center gap-2 mb-1">
            <KeyRound size={13} />
            Admin security
          </p>
          <h2 className="text-xl mb-4">Change admin password</h2>
          <form onSubmit={handleAdminPasswordChange} className="space-y-3">
            <Field label="Current admin password" name="currentPassword" type="password" />
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="New admin password" name="newPassword" type="password" />
              <Field label="Confirm new password" name="confirmPassword" type="password" />
            </div>
            <Button type="submit" disabled={pwdBusy}>
              <KeyRound />
              {pwdBusy ? "Updating…" : "Update admin password"}
            </Button>
          </form>
        </section>
      </div>

      {/* Customer Accounts & Password Management */}
      <section className="panel mb-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-xl">Accounts &amp; password management</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Passwords are stored securely hashed (never in plain text). Reset any customer’s
              password or add a customer account here.
            </p>
          </div>
          <Button variant="outline" onClick={() => setShowAddCustomer((v) => !v)}>
            <UserPlus />
            {showAddCustomer ? "Close form" : "Add customer"}
          </Button>
        </div>

        {lastIssued && (
          <div className="border rounded-md p-4 mb-5 bg-muted/50 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <strong>New password set for {lastIssued.email}:</strong>{" "}
              <code className="px-2 py-1 rounded bg-card border font-mono">
                {lastIssued.tempPassword}
              </code>
              <span className="block text-xs text-muted-foreground mt-1">
                Copy and share this now — it will not be shown again once dismissed.
              </span>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(lastIssued.tempPassword);
                  toast.success("Password copied");
                }}
              >
                <Copy />
                Copy
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setLastIssued(null)}>
                Dismiss
              </Button>
            </div>
          </div>
        )}

        {showAddCustomer && (
          <form onSubmit={handleCreateCustomer} className="border rounded-md p-4 mb-5 space-y-3">
            <h3 className="text-base font-semibold">Add a new customer account</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <Field label="Full name" name="name" />
              <Field label="Email address" name="email" type="email" />
              <Field label="Phone number" name="phone" type="tel" />
              <Field label="Hostel name" name="hostel" />
              <Field label="Room number" name="room" />
              <Field label="Initial password (min 6 chars)" name="password" type="password" />
            </div>
            <Button type="submit" disabled={addCustomerBusy}>
              {addCustomerBusy ? "Creating…" : "Create customer account"}
            </Button>
          </form>
        )}

        <div className="mb-4 max-w-md">
          <label className="field">
            Search accounts
            <input
              type="search"
              placeholder="Search by name, email, phone, hostel or room…"
              value={accountQuery}
              onChange={(e) => setAccountQuery(e.target.value)}
            />
          </label>
        </div>

        <div className="divide-y border-y">
          {filteredAccounts.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No matching accounts found.</p>
          ) : (
            filteredAccounts.map((acc) => (
              <div key={acc.id} className="py-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
                  <div>
                    <div className="flex items-center gap-2">
                      <strong>{acc.full_name || "Unnamed account"}</strong>
                      <span className="pill">{acc.role === "admin" ? "Admin" : "Customer"}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 break-all">
                      {acc.email} {acc.phone ? `· ${acc.phone}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {acc.hostel_name || "No hostel"} · {acc.room_number || "No room"} ·{" "}
                      {acc.ordersCount} orders ({money(acc.totalSpent)})
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Password: <strong>Hashed</strong> · Updated{" "}
                      {new Date(acc.password_updated_at).toLocaleString("en-IN")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {acc.phone && (
                      <Button asChild size="sm" variant="outline">
                        <a href={"tel:" + acc.phone}>
                          <Phone />
                          Call
                        </a>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (resetTargetId === acc.id) {
                          setResetTargetId(null);
                          setResetPasswordValue("");
                        } else {
                          setResetTargetId(acc.id);
                          setResetPasswordValue(generateReadablePin());
                        }
                      }}
                    >
                      <KeyRound />
                      {resetTargetId === acc.id ? "Cancel" : "Reset password"}
                    </Button>
                  </div>
                </div>

                {resetTargetId === acc.id && (
                  <div className="flex flex-wrap items-end gap-3 bg-muted/40 p-3 rounded-md border">
                    <label className="field flex-1 min-w-[200px]">
                      New password for {acc.email}
                      <input
                        type="text"
                        minLength={6}
                        maxLength={128}
                        value={resetPasswordValue}
                        onChange={(e) => setResetPasswordValue(e.target.value)}
                      />
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setResetPasswordValue(generateReadablePin())}
                    >
                      <RefreshCw />
                      Generate
                    </Button>
                    <Button
                      type="button"
                      disabled={resetBusy}
                      onClick={() => handleResetUserPassword(acc.id, acc.email)}
                    >
                      {resetBusy ? "Saving…" : "Save new password"}
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Daily Business Records & Ledger */}
      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-xl flex items-center gap-2">
              <FileText size={18} />
              Day-to-day business records
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Log daily cash sales, expenses, stock purchases, notes, and track password &amp; order
              activity.
            </p>
          </div>
          <Button variant="outline" onClick={exportRecordsCsv}>
            <Download />
            Export records CSV
          </Button>
        </div>

        <form onSubmit={handleAddRecord} className="border rounded-md p-4 mb-6 space-y-3">
          <h3 className="text-base font-semibold">Add daily record</h3>
          <div className="grid sm:grid-cols-4 gap-3">
            <label className="field">
              Category
              <select name="record_type" defaultValue="note">
                <option value="note">Daily Note</option>
                <option value="sale">Cash Sale</option>
                <option value="expense">Expense</option>
                <option value="stock">Stock Purchase</option>
                <option value="cash_register">Cash Register</option>
              </select>
            </label>
            <div className="sm:col-span-2">
              <Field
                label="Title"
                name="title"
                placeholder="e.g. Evening cash tally or Maggi stock"
              />
            </div>
            <label className="field">
              Amount (₹, optional)
              <input name="amount" type="number" min="0" step="0.01" placeholder="0" />
            </label>
          </div>
          <label className="field">
            Details / notes (optional)
            <input name="details" type="text" maxLength={1000} placeholder="Extra details…" />
          </label>
          <Button type="submit" disabled={recordBusy}>
            <Plus />
            {recordBusy ? "Saving…" : "Save record"}
          </Button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["all", "All records"],
                ["business", "Daily notes & expenses"],
                ["orders", "Orders & payments"],
                ["passwords", "Password activity"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={recordFilter === key ? "default" : "outline"}
                onClick={() => setRecordFilter(key)}
              >
                {label}
              </Button>
            ))}
          </div>
          <input
            type="search"
            className="border rounded-md px-3 py-2 text-sm bg-card min-w-[220px]"
            placeholder="Filter records…"
            value={recordQuery}
            onChange={(e) => setRecordQuery(e.target.value)}
          />
        </div>

        {unifiedRecords.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">
            No records match this filter yet.
          </p>
        ) : (
          <div className="divide-y border-y">
            {unifiedRecords.map((item) => (
              <div
                key={item.id}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="pill">{item.badge}</span>
                    <strong>{item.title}</strong>
                  </div>
                  {item.details && (
                    <p className="text-xs text-muted-foreground mt-1">{item.details}</p>
                  )}
                  <p className="text-[11px] text-muted-foreground mt-1">
                    {new Date(item.createdAt).toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {item.amount !== null && <strong>{money(item.amount)}</strong>}
                  {item.deletable && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Delete record"
                      onClick={() => handleDeleteRecord(item.id)}
                    >
                      <Trash2 size={15} />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </AdminPage>
  );
}
