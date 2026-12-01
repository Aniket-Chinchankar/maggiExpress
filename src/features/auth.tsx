import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Brand } from "./storefront";
import { signInUser, registerUser, setupInitialAdmin, changeOwnPassword } from "./data";
import { useSession } from "./session";

export function Field({
  label,
  name,
  type = "text",
  defaultValue = "",
  required = true,
  placeholder,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="field">
      {label}
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        placeholder={placeholder}
        minLength={type === "password" ? 6 : undefined}
        maxLength={type === "password" ? 128 : 150}
        autoComplete={type === "password" ? "current-password" : name}
      />
    </label>
  );
}

export function AuthPage({
  register = false,
  admin = false,
  reset = false,
}: {
  register?: boolean;
  admin?: boolean;
  reset?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const nav = useNavigate();
  const { user, adminSetupRequired, refreshSession } = useSession();

  const doSignIn = useServerFn(signInUser);
  const doRegister = useServerFn(registerUser);
  const doSetupAdmin = useServerFn(setupInitialAdmin);
  const doChangePassword = useServerFn(changeOwnPassword);

  const isAdminSetup = admin && adminSetupRequired;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");

    try {
      if (reset) {
        if (!user) {
          throw new Error("Sign in first, or ask the shop administrator to reset your password.");
        }
        const currentPassword = String(f.get("currentPassword") ?? "");
        const confirmPassword = String(f.get("confirmPassword") ?? "");
        if (password !== confirmPassword) throw new Error("New passwords do not match");
        await doChangePassword({ data: { currentPassword, newPassword: password } });
        await refreshSession();
        setNotice("Password updated. You can continue using your account.");
      } else if (isAdminSetup) {
        const confirmPassword = String(f.get("confirmPassword") ?? "");
        if (password !== confirmPassword) throw new Error("Passwords do not match");
        await doSetupAdmin({
          data: {
            name: String(f.get("name") ?? "Business Owner"),
            email,
            password,
          },
        });
        await refreshSession();
        await nav({ to: "/admin/dashboard" });
      } else if (register) {
        await doRegister({
          data: {
            email,
            password,
            name: String(f.get("name") ?? ""),
            phone: String(f.get("phone") ?? ""),
            hostel: String(f.get("hostel") ?? ""),
            room: String(f.get("room") ?? ""),
          },
        });
        await refreshSession();
        await nav({ to: "/home" });
      } else {
        await doSignIn({ data: { email, password, adminOnly: admin } });
        await refreshSession();
        await nav({ to: admin ? "/admin/dashboard" : "/home" });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-layout">
      <div className="flex justify-center mb-10">
        <Brand />
      </div>
      <h1 className="text-3xl mb-2">
        {reset
          ? "Update your password"
          : forgot
            ? "Need a password reset?"
            : isAdminSetup
              ? "Owner Admin Setup"
              : register
                ? "Your next bowl starts here."
                : admin
                  ? "Admin sign in"
                  : "Welcome back."}
      </h1>
      <p className="text-sm text-muted-foreground mb-7">
        {isAdminSetup
          ? "Create your business owner password once. You can change it anytime from Records & Passwords."
          : admin
            ? "Manage orders, your menu, records and passwords."
            : register
              ? "Good food is one account away."
              : "A little comfort is waiting for you."}
      </p>

      {forgot ? (
        <div className="panel space-y-4">
          <p className="text-sm">
            {admin
              ? "If you forgot your administrator password, re-configure it via environment variables (ADMIN_EMAIL / ADMIN_INITIAL_PASSWORD) or reset it from a signed-in admin session on Records & Passwords."
              : "Ask the Maggi Express owner/admin to reset your password from their Records & Passwords page — they can issue a new password for your account right away."}
          </p>
          <Button type="button" variant="outline" onClick={() => setForgot(false)}>
            Back to sign in
          </Button>
        </div>
      ) : notice ? (
        <div className="panel text-success">
          <p>{notice}</p>
          <Button asChild variant="outline" className="mt-4">
            <Link to="/home">Continue</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          {(register || isAdminSetup) && (
            <Field
              label="Full name"
              name="name"
              defaultValue={isAdminSetup ? "Business Owner" : ""}
            />
          )}
          {!reset && (
            <Field
              label="Email address"
              name="email"
              type="email"
              defaultValue={isAdminSetup ? "a1n0i4ket@gmail.com" : ""}
            />
          )}
          {register && (
            <>
              <Field label="Phone number" name="phone" type="tel" />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Hostel name" name="hostel" />
                <Field label="Room number" name="room" />
              </div>
            </>
          )}
          {reset && <Field label="Current password" name="currentPassword" type="password" />}
          <Field
            label={
              reset
                ? "New password"
                : isAdminSetup
                  ? "Choose admin password (min 6 characters)"
                  : "Password"
            }
            name="password"
            type="password"
          />
          {(reset || isAdminSetup) && (
            <Field label="Confirm password" name="confirmPassword" type="password" />
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button size="lg" disabled={busy} type="submit" className="w-full">
            {busy
              ? "Please wait…"
              : reset
                ? "Update password"
                : isAdminSetup
                  ? "Create admin account & enter"
                  : register
                    ? "Create account"
                    : "Sign in"}
          </Button>
          {!register && !reset && !isAdminSetup && (
            <Button type="button" variant="link" onClick={() => setForgot(true)}>
              Forgot password?
            </Button>
          )}
        </form>
      )}

      {!admin && !reset && !forgot && (
        <p className="text-center text-sm mt-5">
          {register ? "Already have an account?" : "New to Maggi Express?"}{" "}
          <Link to={register ? "/login" : "/register"} className="text-primary font-medium">
            {register ? "Sign in" : "Create an account"}
          </Link>
        </p>
      )}
      {admin && !isAdminSetup && (
        <p className="text-xs text-muted-foreground mt-5">
          Sign in with your administrator email and password. You can manage passwords and business
          records from the Records &amp; Passwords tab.
        </p>
      )}
      <Button asChild variant="ghost" className="w-full mt-6">
        <Link to="/">Back to menu</Link>
      </Button>
    </div>
  );
}
