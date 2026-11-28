import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppEnv } from './app';
import { b64url, fromB64url, sha256Hex } from './b64';
import type { Sql } from './db';

const ITERATIONS = 210_000;
const SESSION_DAYS = 30;
const COOKIE = 'sid';
const COOKIE_PATH = '/api';

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

/** "pbkdf2$<iterations>$<salt>$<hash>", base64url parts. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64url(salt)}$${b64url(await derive(password, salt, ITERATIONS))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, saltPart, hashPart] = stored.split('$');
  const iterations = Number(iter);
  if (scheme !== 'pbkdf2' || !Number.isInteger(iterations) || iterations < 10_000 || iterations > 2_000_000 || !saltPart || !hashPart) {
    return false;
  }
  try {
    const expected = fromB64url(hashPart);
    const actual = await derive(password, fromB64url(saltPart), iterations);
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Creates the owner account, or resets its password if the email exists. */
export async function createAdmin(sql: Sql, email: string, password: string): Promise<number> {
  const hash = await hashPassword(password);
  const [row] = await sql`
    insert into app.admins (email, password_hash) values (${normalizeEmail(email)}, ${hash})
    on conflict (email) do update set password_hash = excluded.password_hash
    returning id`;
  return row.id as number;
}

function isHttps(c: Context): boolean {
  const proto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim();
  return (proto ?? new URL(c.req.url).protocol.replace(':', '')) === 'https';
}

export async function startSession(c: Context, sql: Sql, adminId: number): Promise<void> {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await sql`delete from app.sessions where expires_at < now()`;
  await sql`
    insert into app.sessions (token_hash, admin_id, expires_at)
    values (${await sha256Hex(token)}, ${adminId}, now() + make_interval(days => ${SESSION_DAYS}))`;
  setCookie(c, COOKIE, token, { path: COOKIE_PATH, httpOnly: true, sameSite: 'Lax', secure: isHttps(c), maxAge: SESSION_DAYS * 86400 });
}

export async function endSession(c: Context, sql: Sql): Promise<void> {
  const token = getCookie(c, COOKIE);
  if (token) await sql`delete from app.sessions where token_hash = ${await sha256Hex(token)}`;
  deleteCookie(c, COOKIE, { path: COOKIE_PATH, secure: isHttps(c) });
}

/** Ends every session of this owner except the one with `keepHash`; returns how many were ended. */
export async function revokeOtherSessions(sql: Sql, adminId: number, keepHash: string): Promise<number> {
  const rows = await sql`delete from app.sessions where admin_id = ${adminId} and token_hash <> ${keepHash} returning 1`;
  return rows.length;
}

/** 401 unless the request carries a live session; sets c.var.adminId and c.var.sessionHash. */
export function requireAdmin(sql: Sql): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const token = getCookie(c, COOKIE);
    if (!token || token.length > 100) return c.json({ error: 'unauthorized' }, 401);
    const hash = await sha256Hex(token);
    const rows = await sql`select admin_id from app.sessions where token_hash = ${hash} and expires_at > now()`;
    if (rows.length === 0) return c.json({ error: 'unauthorized' }, 401);
    c.set('adminId', rows[0].admin_id as number);
    c.set('sessionHash', hash);
    c.header('Cache-Control', 'no-store');
    await next();
  };
}
