import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { DATE_AHEAD_DAYS, issuesToFields, kzToday, MAX_PHOTO_BYTES, orderInputSchema } from '../../shared/order';
import { type Quote, QuoteError, quote } from '../../shared/pricing';
import type { AppEnv, Deps } from '../app';
import { decodeImage, isRealDate, readJson } from '../http';
import { clientIp, hit } from '../ratelimit';
import { findOrderByClientKey, getCatalog, getCompany, insertOrder } from '../repo';

export function publicRoutes(deps: Required<Pick<Deps, 'sql' | 'now' | 'onOrderCreated'>>) {
  const { sql, now } = deps;
  const r = new Hono<AppEnv>();

  r.get('/health', (c) => c.json({ ok: true }));

  r.get('/catalog', async (c) => {
    const [catalog, company] = await Promise.all([getCatalog(sql), getCompany(sql)]);
    c.header('Cache-Control', 'no-cache');
    return c.json({ catalog, company });
  });

  r.post('/orders', bodyLimit({ maxSize: 4 * 1024 * 1024, onError: (c) => c.json({ error: 'too_large' }, 413) }), async (c) => {
    const body = await readJson(c);
    if (body === undefined) return c.json({ error: 'bad_json' }, 400);
    const parsed = orderInputSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: 'validation', fields: issuesToFields(parsed.error.issues) }, 400);
    const input = parsed.data;

    // A retry of an order that already went through (double tap, flaky network).
    const existing = await findOrderByClientKey(sql, input.clientKey);
    if (existing) return c.json({ number: existing.number, total: existing.total }, 200);

    const catalog = await getCatalog(sql);
    const fields: string[] = [];
    if (catalog.cities.some((x) => x.active) && !input.cityId) fields.push('cityId');
    if (!catalog.timeSlots.includes(input.customer.slot)) fields.push('customer.slot');
    const date = input.customer.date;
    if (!isRealDate(date) || date < kzToday(now(), -1) || date > kzToday(now(), DATE_AHEAD_DAYS)) fields.push('customer.date');

    const photos: { mime: string; data: Uint8Array }[] = [];
    for (const [i, p] of input.photos.entries()) {
      const decoded = decodeImage(p, MAX_PHOTO_BYTES);
      if (decoded === 'too_large') return c.json({ error: 'photo_too_large', index: i }, 400);
      if (decoded === null) fields.push(`photos.${i}`);
      else photos.push(decoded);
    }
    if (fields.length > 0) return c.json({ error: 'validation', fields }, 400);

    let priced: Quote;
    try {
      priced = quote(catalog, { items: input.items, options: input.options, cityId: input.cityId ?? null });
    } catch (e) {
      if (!(e instanceof QuoteError)) throw e;
      if (e.code.startsWith('unknown_')) return c.json({ error: 'catalog_changed', code: e.code, index: e.index ?? null }, 409);
      return c.json({ error: 'validation', fields: [e.index === undefined ? 'items' : `items.${e.index}`] }, 400);
    }

    if (!(await hit(sql, `order:${clientIp((n) => c.req.header(n))}`, 10, 600))) return c.json({ error: 'rate_limited' }, 429);

    const order = await insertOrder(sql, {
      clientKey: input.clientKey,
      customerName: input.customer.name,
      phone: input.customer.phone,
      cityId: priced.city?.id ?? null,
      city: priced.city?.name.ru ?? null,
      address: input.customer.address,
      date,
      slot: input.customer.slot,
      comment: input.customer.comment,
      lang: input.lang,
      quote: priced,
      photos,
    });
    if (order.created) deps.onOrderCreated(order.id);
    return c.json({ number: order.number, total: order.total }, order.created ? 201 : 200);
  });

  return r;
}
