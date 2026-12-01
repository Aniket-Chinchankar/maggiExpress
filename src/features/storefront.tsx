import { Link, useNavigate, useLocation } from "@tanstack/react-router";
import { useSuspenseQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type ReactNode } from "react";
import {
  Soup,
  ShoppingBag,
  Home,
  UtensilsCrossed,
  ClipboardList,
  UserRound,
  MapPin,
  ArrowRight,
  Plus,
  Minus,
  Flame,
  Leaf,
  ShieldCheck,
  LogOut,
  Mail,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import maggiImage from "@/assets/chicken-maggi.jpg";
import { catalogOptions, accountOptions, setCart, signOutUser } from "./data";
import { useSession } from "./session";
import { money } from "./rules";
export const foodImage = maggiImage;
export function Brand() {
  const { data } = useQuery(catalogOptions);
  const name = data?.settings.business_name ?? "Maggi Express";
  return (
    <Link to="/" className="brand">
      <span className="brand-icon">
        <Soup size={24} />
      </span>
      <span className="brand-word">
        {name === "Maggi Express" ? (
          <>
            Maggi<span className="text-primary"> Express</span>
          </>
        ) : (
          name
        )}
        <span className="block text-[9px] font-sans font-medium text-muted-foreground tracking-widest">
          HOSTEL HUNGER, SORTED.
        </span>
      </span>
    </Link>
  );
}
const navigation = [
  { to: "/home", label: "Home", icon: Home },
  { to: "/menu", label: "Menu", icon: UtensilsCrossed },
  { to: "/orders", label: "My Orders", icon: ClipboardList },
  { to: "/profile", label: "Profile", icon: UserRound },
] as const;
export function Shell({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { user, refreshSession } = useSession();
  const nav = useNavigate();
  const cache = useQueryClient();
  const location = useLocation();
  const doSignOut = useServerFn(signOutUser);
  const { data } = useQuery({ ...accountOptions, enabled: !!user });
  const { data: catalog } = useQuery(catalogOptions);
  const contact = catalog?.settings.contact_email ?? "a1n0i4ket@gmail.com";
  const count = data?.cart.reduce((s, c) => s + c.quantity, 0) ?? 0;
  const logout = async () => {
    await doSignOut();
    await cache.cancelQueries();
    cache.clear();
    await refreshSession();
    await nav({ to: "/auth", replace: true });
  };
  return (
    <>
      <header className="app-header">
        <div className="page-width">
          <Brand />
          <nav className="desktop-nav hidden md:flex">
            {navigation.slice(0, 3).map((n) => (
              <Button key={n.to} variant="ghost" asChild>
                <Link
                  className={
                    "nav-link " +
                    (location.pathname === n.to || (location.pathname === "/" && n.to === "/home")
                      ? "active"
                      : "")
                  }
                  to={n.to}
                >
                  {n.label}
                </Link>
              </Button>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="icon" title="View cart">
              <Link to="/checkout" aria-label={`Cart, ${count} items`}>
                <ShoppingBag />
                {count > 0 && <span className="text-xs text-primary">{count}</span>}
              </Link>
            </Button>
            {user ? (
              <>
                <Button variant="outline" asChild className="hidden sm:inline-flex">
                  <Link to={data?.isAdmin ? "/admin/dashboard" : "/profile"}>
                    <UserRound />
                    {data?.profile.full_name.split(" ")[0] || "Account"}
                  </Link>
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={logout}
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut />
                </Button>
              </>
            ) : (
              <Button asChild>
                <Link to="/login">
                  <UserRound className="hidden sm:block" />
                  Sign in
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>
      {admin && (
        <nav className="page-width admin-nav">
          {(
            [
              ["dashboard", "Dashboard"],
              ["orders", "Orders"],
              ["products", "Products"],
              ["payments", "Payments"],
              ["customers", "Customers"],
              ["records", "Records & Passwords"],
              ["settings", "Settings"],
            ] as const
          ).map(([slug, label]) => (
            <Button
              asChild
              variant={location.pathname === `/admin/${slug}` ? "default" : "ghost"}
              key={slug}
            >
              <Link to={`/admin/${slug}`}>{label}</Link>
            </Button>
          ))}
        </nav>
      )}
      <main>{children}</main>
      <footer className="footer-band">
        <div className="page-width flex flex-wrap items-center justify-between gap-5">
          <div>
            <Brand />
            <p className="mt-3 text-xs text-muted-foreground">
              Freshly made. Honestly priced. Right to your room.
            </p>
          </div>
          <div className="text-xs text-muted-foreground">
            <a href={"mailto:" + contact} className="flex gap-2 items-center">
              <Mail size={14} />
              {contact}
            </a>
            <Link to="/admin/login" className="block mt-3">
              Admin sign in <ChevronRight className="inline" size={12} />
            </Link>
          </div>
        </div>
      </footer>
      {!admin && (
        <nav className="mobile-nav">
          {navigation.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className={
                location.pathname === n.to || (location.pathname === "/" && n.to === "/home")
                  ? "active"
                  : ""
              }
            >
              <n.icon size={21} />
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
export function Quantity({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center border rounded-md bg-card h-10 shrink-0">
      <Button
        variant="ghost"
        size="icon"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
        aria-label="Decrease quantity"
      >
        <Minus />
      </Button>
      <span className="w-7 text-center text-sm font-semibold">{value}</span>
      <Button
        variant="ghost"
        size="icon"
        disabled={value >= 50}
        onClick={() => onChange(value + 1)}
        aria-label="Increase quantity"
      >
        <Plus />
      </Button>
    </div>
  );
}
export function Storefront({ menu = false }: { menu?: boolean }) {
  const { data } = useSuspenseQuery(catalogOptions);
  const { user } = useSession();
  const { data: acc } = useQuery({ ...accountOptions, enabled: !!user });
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const cache = useQueryClient();
  const update = useServerFn(setCart);
  const add = async (id: string, now = false) => {
    if (!user) {
      toast.info("Sign in to add your meal");
      await nav({ to: "/login" });
      return;
    }
    setBusy(true);
    try {
      const old = acc?.cart.find((c) => c.product_id === id)?.quantity ?? 0;
      await update({ data: { product: id, quantity: Math.min(50, old + qty) } });
      await cache.invalidateQueries({ queryKey: ["account"] });
      toast.success("Added to your cart");
      if (now) await nav({ to: "/checkout" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to update cart");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell>
      <div className="page-width pt-7">
        <div className="flex justify-between items-center mb-6 text-xs">
          <span className="flex items-center gap-2 text-muted-foreground">
            <MapPin size={15} className="text-primary" />
            Delivered to{" "}
            <strong className="text-foreground">
              {acc?.profile.hostel_name || "your hostel room"}
            </strong>
          </span>
          <span className="pill">
            <span className="size-1.5 rounded-full bg-success" />
            {data.settings.accepting_orders ? "Taking orders" : "Orders paused"}
          </span>
        </div>
        {!menu && (
          <section className="hero-band">
            <img
              src={foodImage}
              className="hero-photo"
              alt="Fresh Chicken Maggi with chicken, peppers and coriander"
              width={1536}
              height={1024}
            />
            <div className="hero-copy">
              <span className="eyebrow text-success flex items-center gap-2 mb-4">
                <Flame size={14} />
                Your comfort food, upgraded
              </span>
              <h1 className="hero-title">
                {data.settings.business_name}.<br />
                <span className="text-primary">Big on comfort.</span>
              </h1>
              <p className="text-sm text-muted-foreground leading-6 mt-5">
                Hot and delicious Chicken Maggi delivered directly to your hostel room.
              </p>
              <div className="hero-actions flex items-center gap-4 mt-7">
                <Button
                  size="lg"
                  onClick={() =>
                    document.getElementById("menu")?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  Explore the menu
                  <ArrowRight />
                </Button>
                <span className="text-xs font-medium hidden sm:flex gap-1 items-center">
                  <MapPin size={13} />
                  Room-door delivery
                </span>
              </div>
            </div>
          </section>
        )}
        {!menu && (
          <div className="grid grid-cols-3 border-b py-6 mb-9 gap-2">
            <div className="flex gap-3 items-center justify-center">
              <Flame className="text-primary shrink-0" />
              <div>
                <strong className="block text-xs sm:text-sm">Made fresh</strong>
                <span className="text-[10px] sm:text-xs text-muted-foreground">
                  Cooked for your order
                </span>
              </div>
            </div>
            <div className="flex gap-3 items-center justify-center">
              <MapPin className="text-success shrink-0" />
              <div>
                <strong className="block text-xs sm:text-sm">Room-door delivery</strong>
                <span className="text-[10px] sm:text-xs text-muted-foreground">
                  No stepping out needed
                </span>
              </div>
            </div>
            <div className="flex gap-3 items-center justify-center">
              <ShieldCheck className="text-primary shrink-0" />
              <div>
                <strong className="block text-xs sm:text-sm">No hidden charges</strong>
                <span className="text-[10px] sm:text-xs text-muted-foreground">Just good food</span>
              </div>
            </div>
          </div>
        )}
        <section id="menu">
          <div className="flex items-end justify-between mb-6">
            <div>
              <p className="eyebrow text-primary mb-2">A little bowl of happiness</p>
              <h2 className="section-title">{menu ? "Our menu" : "What are you craving?"}</h2>
              <p className="text-xs text-muted-foreground mt-2">
                Fresh ingredients. Familiar flavours. A whole lot of love.
              </p>
            </div>
            <span className="hidden sm:block text-xs text-muted-foreground">
              {data.products.length} delicious {data.products.length === 1 ? "choice" : "choices"}
            </span>
          </div>
          <div className="grid md:grid-cols-[350px_1fr] gap-10 items-center">
            <div className="grid gap-5">
              {data.products.map((p) => (
                <article className="product-card" key={p.id}>
                  <div className="relative">
                    <img
                      src={p.image_url || foodImage}
                      loading="lazy"
                      width={1536}
                      height={1024}
                      className="product-image"
                      alt={p.name}
                    />
                    <span className="absolute top-4 left-4 pill bg-card text-foreground">
                      <Flame size={12} />
                      Freshly prepared
                    </span>
                  </div>
                  <div className="p-5">
                    <div className="flex justify-between items-center">
                      <h3 className="text-xl">{p.name}</h3>
                      <span
                        className="text-xs text-primary border border-primary p-1"
                        title="Contains chicken"
                      >
                        ●
                      </span>
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground mt-2">{p.description}</p>
                    <div className="flex items-center gap-2 mt-4 text-[11px] text-muted-foreground">
                      <Leaf size={13} />
                      {p.category}
                      <span>·</span>Freshly cooked<span>·</span>Chicken
                    </div>
                    <div className="flex justify-between items-center mt-5">
                      <div>
                        <strong className="text-xl">{money(p.price)}</strong>
                        <span className="block text-[10px] text-muted-foreground">
                          per plate · no extra charges
                        </span>
                      </div>
                      <Quantity value={qty} onChange={setQty} />
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-4">
                      <Button
                        variant="outline"
                        disabled={busy || !p.is_available || !data.settings.accepting_orders}
                        onClick={() => add(p.id)}
                      >
                        <Plus />
                        Add to cart
                      </Button>
                      <Button
                        disabled={busy || !p.is_available || !data.settings.accepting_orders}
                        onClick={() => add(p.id, true)}
                      >
                        {p.is_available ? "Order now" : "Unavailable"}
                        <ArrowRight />
                      </Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <aside className="hidden md:block px-10">
              <span className="eyebrow text-success">Good food. Zero fuss.</span>
              <h2 className="text-4xl leading-tight mt-4">
                Your room.
                <br />
                Your favourite bowl.
              </h2>
              <p className="text-sm text-muted-foreground leading-7 mt-4 max-w-sm">
                From study breaks to evening cravings, we bring a freshly prepared bowl of Chicken
                Maggi straight to your door.
              </p>
              <div className="flex flex-col gap-5 mt-7 text-sm">
                <span className="flex gap-3">
                  <ShieldCheck className="text-success" />
                  Pay online or cash on delivery
                </span>
                <span className="flex gap-3">
                  <MapPin className="text-success" />
                  {data.settings.delivery_instructions}
                </span>
                <span className="flex gap-3">
                  <ClipboardList className="text-success" />
                  Follow your order from kitchen to room
                </span>
              </div>
            </aside>
          </div>
        </section>
      </div>
    </Shell>
  );
}
