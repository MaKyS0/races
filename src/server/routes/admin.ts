import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { catalogSchema, companySchema } from '../../shared/catalog';
import { issuesToFields, kzToday, ORDER_STATUSES } from '../../shared/order';
import type { QuoteLine } from '../../shared/pricing';
import type { AppEnv } from '../app';
import { createAdmin, endSession, normalizeEmail, requireAdmin, revokeOtherSessions, startSession, verifyPassword } from '../auth';
import type { Sql } from '../db';
import { decodeImage, readJson } from '../http';
import { clientIp, hit } from '../ratelimit';
import { getVapid, pushToAll, saveSiteUrl } from '../push';
import { getCatalog, getCompany, setKv } from '../repo';
import { connectBot, getTelegram, linkChats, sendToChats, TelegramError } from '../telegram';

const loginSchema = z.object({ email: z.string().max(200), password: z.string().max(200) });
const passwordSchema = z.object({ current: z.string().max(200), next: z.string().min(8).max(200) });
const patchSchema = z
  .object({ status: z.enum(ORDER_STATUSES).optional(), adminNote: z.string().max(2000).optional() })
  .refine((v) => v.status !== undefined || v.adminNote !== undefined);
const subscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{16,32}$/) }),
});
const telegramSchema = z.object({ token: z.string().trim().min(1).max(100) });
const logoSchema = z.object({
  logo: z.string().max(450_000),
  icons: z.object({ '192': z.string().max(300_000), '512': z.string().max(300_000), '180': z.string().max(300_000) }),
});

const orderColumns = (sql: Sql) => sql`
  id, number, status, customer_name as "customerName", phone, city_id as "cityId", city, address,
  visit_date::text as date, time_slot as slot, total, photo_count as "photoCount",
  created_at as "createdAt", updated_at as "updatedAt"`;

function summarize(lines: QuoteLine[]) {
  return lines.map((l) => ({ categoryName: l.categoryName, name: l.name, unit: l.unit, qty: l.qty, length: l.length, width: l.width }));
}

/** Start of the Kazakhstan calendar day `daysBack` days ago, as an instant. */
function kzDayStart(now: Date, daysBack: number): Date {
  return new Date(`${kzToday(now, -daysBack)}T00:00:00+05:00`);
}

export function adminRoutes({ sql, now, fetch: fetchImpl }: { sql: Sql; now: () => Date; fetch: typeof fetch }) {
  const r = new Hono<AppEnv>();

  r.post('/login', async (c) => {
    const parsed = loginSchema.safeParse(await readJson(c));
    if (!parsed.success) return c.json({ error: 'validation' }, 400);
    if (!(await hit(sql, `login:${clientIp((n) => c.req.header(n))}`, 10, 900))) return c.json({ error: 'rate_limited' }, 429);
    const [admin] = await sql`select id, password_hash from app.admins where email = ${normalizeEmail(parsed.data.email)}`;
    if (!admin || !(await verifyPassword(parsed.data.password, admin.password_hash as string))) {
      return c.json({ error: 'bad_credentials' }, 401);
    }
    await startSession(c, sql, admin.id as number);
    return c.json({ ok: true });
  });

  r.use('*', requireAdmin(sql));

  r.post('/logout', async (c) => {
    await endSession(c, sql);
    return c.json({ ok: true });
  });

  r.get('/me', async (c) => {
    const [admin] = await sql`select email from app.admins where id = ${c.var.adminId}`;
    return c.json({ email: admin.email });
  });

  r.post('/password', async (c) => {
    const parsed = passwordSchema.safeParse(await readJson(c));
    if (!parsed.success) return c.json({ error: 'validation', fields: issuesToFields(parsed.error.issues) }, 400);
    const [admin] = await sql`select email, password_hash from app.admins where id = ${c.var.adminId}`;
    if (!(await verifyPassword(parsed.data.current, admin.password_hash as string))) return c.json({ error: 'bad_credentials' }, 403);
    await createAdmin(sql, admin.email as string, parsed.data.next);
    // A new password must lock out every device that signed in with the old one.
    const signedOut = await revokeOtherSessions(sql, c.var.adminId, c.var.sessionHash);
    return c.json({ ok: true, signedOut });
  });

  r.post('/sessions/revoke-others', async (c) => {
    return c.json({ signedOut: await revokeOtherSessions(sql, c.var.adminId, c.var.sessionHash) });
  });

  r.get('/orders', async (c) => {
    const status = c.req.query('status');
    const statusFilter: string | null = status && (ORDER_STATUSES as readonly string[]).includes(status) ? status : null;
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 100, 1), 200);
    const before = Number(c.req.query('before')) || null;
    const rows = await sql`
      select ${orderColumns(sql)}, quote->'lines' as lines
      from app.orders
      where (${statusFilter}::text is null or status = ${statusFilter})
        and (${before}::int is null or number < ${before})
      order by created_at desc, id desc
      limit ${limit}`;
    const counts = { new: 0, confirmed: 0, done: 0, cancelled: 0 } as Record<string, number>;
    for (const row of await sql`select status, count(*)::int as n from app.orders group by status`) counts[row.status as string] = row.n as number;
    return c.json({ orders: rows.map((o) => ({ ...o, lines: summarize((o.lines as QuoteLine[]) ?? []) })), counts });
  });

  r.get('/orders/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const [order] = await sql`
      select ${orderColumns(sql)}, comment, admin_note as "adminNote", lang, quote
      from app.orders where id = ${id}`;
    if (!order) return c.json({ error: 'not_found' }, 404);
    const photos = await sql`select id from app.order_photos where order_id = ${id} order by id`;
    return c.json({ ...order, photos: photos.map((p) => p.id) });
  });

  r.patch('/orders/:id{[0-9]+}', async (c) => {
    const parsed = patchSchema.safeParse(await readJson(c));
    if (!parsed.success) return c.json({ error: 'validation' }, 400);
    const { status, adminNote } = parsed.data;
    const rows = await sql`
      update app.orders set
        status = coalesce(${status ?? null}, status),
        admin_note = coalesce(${adminNote ?? null}, admin_note),
        updated_at = now()
      where id = ${Number(c.req.param('id'))}
      returning id, status, admin_note as "adminNote"`;
    if (rows.length === 0) return c.json({ error: 'not_found' }, 404);
    return c.json(rows[0]);
  });

  r.get('/orders/:id{[0-9]+}/photos/:photo{[0-9]+}', async (c) => {
    const [photo] = await sql`
      select mime, data from app.order_photos where id = ${Number(c.req.param('photo'))} and order_id = ${Number(c.req.param('id'))}`;
    if (!photo) return c.json({ error: 'not_found' }, 404);
    c.header('Content-Type', photo.mime as string);
    c.header('Cache-Control', 'private, max-age=86400');
    return c.body(photo.data as Uint8Array<ArrayBuffer>);
  });

  r.get('/stats', async (c) => {
    const t = now();
    const [s] = await sql`
      select
        count(*) filter (where created_at >= ${kzDayStart(t, 0)})::int as today_count,
        coalesce(sum(total) filter (where created_at >= ${kzDayStart(t, 0)}), 0)::int as today_sum,
        count(*) filter (where created_at >= ${kzDayStart(t, 6)})::int as week_count,
        coalesce(sum(total) filter (where created_at >= ${kzDayStart(t, 6)}), 0)::int as week_sum,
        count(*) filter (where created_at >= ${kzDayStart(t, 29)})::int as month_count,
        coalesce(sum(total) filter (where created_at >= ${kzDayStart(t, 29)}), 0)::int as month_sum
      from app.orders where status <> 'cancelled'`;
    return c.json({
      today: { count: s.today_count, sum: s.today_sum },
      week: { count: s.week_count, sum: s.week_sum },
      month: { count: s.month_count, sum: s.month_sum },
    });
  });

  r.get('/config', async (c) => {
    const [catalog, company, tgState] = await Promise.all([getCatalog(sql), getCompany(sql), getTelegram(sql)]);
    const telegram = tgState
      ? { connected: tgState.chats.length > 0, botUsername: tgState.botUsername, chats: tgState.chats, linkUrl: `https://t.me/${tgState.botUsername}?start=${tgState.linkCode}` }
      : { connected: false, botUsername: null, chats: [], linkUrl: null };
    return c.json({ catalog, company, telegram });
  });

  r.get('/push/key', async (c) => c.json({ publicKey: (await getVapid(sql)).publicKey }));

  r.post('/push/subscribe', async (c) => {
    const parsed = subscriptionSchema.safeParse(await readJson(c));
    if (!parsed.success) return c.json({ error: 'validation', fields: issuesToFields(parsed.error.issues) }, 400);
    const { endpoint, keys } = parsed.data;
    await sql`
      insert into app.push_subscriptions (endpoint, p256dh, auth, admin_id) values (${endpoint}, ${keys.p256dh}, ${keys.auth}, ${c.var.adminId})
      on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, admin_id = excluded.admin_id`;
    await saveSiteUrl(sql, c.req.header('origin'));
    return c.json({ ok: true });
  });

  r.post('/push/unsubscribe', async (c) => {
    const body = (await readJson(c)) as { endpoint?: unknown } | undefined;
    if (typeof body?.endpoint !== 'string') return c.json({ error: 'validation' }, 400);
    await sql`delete from app.push_subscriptions where endpoint = ${body.endpoint}`;
    return c.json({ ok: true });
  });

  r.post('/push/test', async (c) => {
    const result = await pushToAll(sql, fetchImpl, { title: 'Проверка уведомлений', body: 'Так будут приходить новые заказы.', url: '/admin/', tag: 'test' });
    return c.json(result);
  });

  r.post('/telegram', async (c) => {
    const parsed = telegramSchema.safeParse(await readJson(c));
    if (!parsed.success) return c.json({ error: 'validation' }, 400);
    try {
      const state = await connectBot(sql, fetchImpl, parsed.data.token);
      await saveSiteUrl(sql, c.req.header('origin'));
      return c.json({ botUsername: state.botUsername, linkUrl: `https://t.me/${state.botUsername}?start=${state.linkCode}`, chats: state.chats });
    } catch (e) {
      if (e instanceof TelegramError) return c.json({ error: 'telegram', message: e.message }, 400);
      throw e;
    }
  });

  r.post('/telegram/link', async (c) => {
    try {
      const found = await linkChats(sql, fetchImpl);
      if (found.length === 0) return c.json({ error: 'no_start' }, 404);
      const state = await getTelegram(sql);
      if (state) await sendToChats(fetchImpl, { ...state, chats: found }, 'Готово. Сюда будут приходить новые заказы.');
      return c.json({ chats: state?.chats ?? found });
    } catch (e) {
      if (e instanceof TelegramError) return c.json({ error: 'telegram', message: e.message }, 400);
      throw e;
    }
  });

  r.post('/telegram/test', async (c) => {
    const state = await getTelegram(sql);
    if (!state || state.chats.length === 0) return c.json({ error: 'not_connected' }, 400);
    const results = await sendToChats(fetchImpl, state, 'Проверка: так будут приходить новые заказы.');
    return c.json({ sent: results.filter((r) => r.status === 'fulfilled').length });
  });

  r.delete('/telegram', async (c) => {
    await sql`delete from app.kv where key = 'telegram'`;
    return c.json({ ok: true });
  });

  r.put('/catalog', bodyLimit({ maxSize: 512 * 1024 }), async (c) => {
    const parsed = catalogSchema.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json({ error: 'validation', fields: issuesToFields(parsed.error.issues), issues: parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })) }, 400);
    }
    await setKv(sql, 'catalog', parsed.data);
    return c.json({ catalog: parsed.data });
  });

  r.put('/company', bodyLimit({ maxSize: 64 * 1024 }), async (c) => {
    const parsed = companySchema.safeParse(await readJson(c));
    if (!parsed.success) return c.json({ error: 'validation', fields: issuesToFields(parsed.error.issues) }, 400);
    const current = await getCompany(sql);
    const company = { ...parsed.data, logoVersion: current.logoVersion };
    await setKv(sql, 'company', company);
    return c.json({ company });
  });

  r.post('/logo', bodyLimit({ maxSize: 2 * 1024 * 1024 }), async (c) => {
    const parsed = logoSchema.safeParse(await readJson(c));
    if (!parsed.success) return c.json({ error: 'validation', fields: issuesToFields(parsed.error.issues) }, 400);
    const files = [
      ['logo', parsed.data.logo, 320 * 1024],
      ['icon-192', parsed.data.icons['192'], 200 * 1024],
      ['icon-512', parsed.data.icons['512'], 200 * 1024],
      ['icon-180', parsed.data.icons['180'], 200 * 1024],
    ] as const;
    const decoded = files.map(([name, data, max]) => ({ name, image: decodeImage(data, max) }));
    const bad = decoded.filter((d) => d.image === null || d.image === 'too_large').map((d) => d.name);
    if (bad.length > 0) return c.json({ error: 'validation', fields: bad }, 400);
    const company = await getCompany(sql);
    const logoVersion = (company.logoVersion ?? 0) + 1;
    await sql.begin(async (tx) => {
      for (const { name, image } of decoded) {
        const { mime, data } = image as { mime: string; data: Uint8Array };
        await tx`
          insert into app.assets (name, mime, data, updated_at) values (${name}, ${mime}, ${data}, now())
          on conflict (name) do update set mime = excluded.mime, data = excluded.data, updated_at = now()`;
      }
    });
    await setKv(sql, 'company', { ...company, logoVersion });
    return c.json({ logoVersion });
  });

  r.delete('/logo', async (c) => {
    await sql`delete from app.assets where name in ('logo', 'icon-192', 'icon-512', 'icon-180')`;
    const company = await getCompany(sql);
    await setKv(sql, 'company', { ...company, logoVersion: null });
    return c.json({ logoVersion: null });
  });

  return r;
}

