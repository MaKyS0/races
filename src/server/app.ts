import { Hono } from 'hono';
import { z } from 'zod';
import ru from 'zod/v4/locales/ru.js';
import { migrate, type Sql } from './db';
import { notifyNewOrder } from './notify';
import { adminRoutes } from './routes/admin';
import { assetRoutes } from './routes/assets';
import { publicRoutes } from './routes/public';

export interface Deps {
  sql: Sql;
  /** Work to finish after the response (notifications). Edge runtimes pass waitUntil here. */
  defer?: (p: Promise<unknown>) => void;
  fetch?: typeof fetch;
  now?: () => Date;
  /** Called with the id of every newly created order (after the response is built). */
  onOrderCreated?: (orderId: number) => void;
}

export type AppEnv = { Variables: { adminId: number; sessionHash: string } };

// Validation messages the owner may see in the price editor are in Russian.
z.config(ru());

export function createApp(deps: Deps) {
  const sql = deps.sql;
  const now = deps.now ?? (() => new Date());
  const fetchImpl = deps.fetch ?? ((input, init) => fetch(input, init));
  const defer =
    deps.defer ??
    ((p: Promise<unknown>) => {
      p.catch((e) => console.error('background task failed', e));
    });
  const onOrderCreated = deps.onOrderCreated ?? ((id: number) => defer(notifyNewOrder({ sql, fetch: fetchImpl }, id)));

  let ready: Promise<void> | null = null;
  const app = new Hono<AppEnv>().basePath('/api');

  app.use('*', async (c, next) => {
    ready ??= migrate(sql).catch((e) => {
      ready = null;
      throw e;
    });
    await ready;
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
  });

  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: 'server' }, 500);
  });
  app.notFound((c) => c.json({ error: 'not_found' }, 404));

  app.route('/', publicRoutes({ sql, now, onOrderCreated }));
  app.route('/', assetRoutes({ sql }));
  app.route('/admin', adminRoutes({ sql, now, fetch: fetchImpl }));
  return app;
}
