import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import {
  deleteCookie,
  getCookie,
  getRequestProtocol,
  setCookie,
} from "@tanstack/react-start/server";
import { getDb, type SqlClient } from "./db.server";

export const SESSION_COOKIE_NAME = "maggi_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface AuthSessionUser {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  hostel_name: string;
  room_number: string;
  isAdmin: boolean;
  password_updated_at: string;
  created_at: string;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) return false;
  try {
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

async function getSigningSecret(db: SqlClient): Promise<string> {
  const envSecret = process.env["AUTH_SECRET"];
  if (envSecret && envSecret.length >= 16) return envSecret;
  const row = await db.queryOne<{ value: string }>(
    `SELECT value FROM app_config WHERE key = 'auth_secret'`,
  );
  if (!row?.value) throw new Error("Session configuration unavailable");
  return row.value;
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

function createToken(userId: string, secret: string): string {
  const payload = {
    uid: userId,
    exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

function verifyToken(token: string, secret: string): { uid: string } | null {
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const payloadB64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payloadB64 || !sig) return null;
  const expectedSig = signPayload(payloadB64, secret);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      uid?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.uid !== "string" || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Date.now()) return null;
    return { uid: parsed.uid };
  } catch {
    return null;
  }
}

export async function setSessionCookieForUser(userId: string): Promise<void> {
  const db = await getDb();
  const secret = await getSigningSecret(db);
  const token = createToken(userId, secret);
  let isHttps = process.env["VERCEL"] === "1" || process.env["VERCEL"] === "true";
  try {
    isHttps = isHttps || getRequestProtocol() === "https";
  } catch {
    // ignore outside request context
  }
  setCookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttps,
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(): void {
  deleteCookie(SESSION_COOKIE_NAME, { path: "/" });
}

export async function getAuthenticatedUser(): Promise<AuthSessionUser | null> {
  let token: string | undefined;
  try {
    token = getCookie(SESSION_COOKIE_NAME);
  } catch {
    return null;
  }
  if (!token) return null;

  const db = await getDb();
  const secret = await getSigningSecret(db);
  const claims = verifyToken(token, secret);
  if (!claims) return null;

  const user = await db.queryOne<{
    id: string;
    email: string;
    full_name: string;
    phone: string;
    hostel_name: string;
    room_number: string;
    password_updated_at: string;
    created_at: string;
  }>(
    `SELECT id, email, full_name, phone, hostel_name, room_number, password_updated_at, created_at
     FROM users WHERE id = ?`,
    [claims.uid],
  );
  if (!user) return null;

  const adminRole = await db.queryOne<{ id: string }>(
    `SELECT id FROM user_roles WHERE user_id = ? AND role = 'admin'`,
    [user.id],
  );

  return {
    ...user,
    isAdmin: Boolean(adminRole),
  };
}

export async function requireAuthUser(): Promise<AuthSessionUser> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Unauthorized: Please sign in");
  return user;
}

export async function requireAdminUser(): Promise<AuthSessionUser> {
  const user = await requireAuthUser();
  if (!user.isAdmin) throw new Error("Forbidden: Administrator access required");
  return user;
}

export async function hasAnyAdmin(): Promise<boolean> {
  const db = await getDb();
  const row = await db.queryOne<{ cnt: number | string }>(
    `SELECT COUNT(*) AS cnt FROM user_roles WHERE role = 'admin'`,
  );
  return Number(row?.cnt ?? 0) > 0;
}
