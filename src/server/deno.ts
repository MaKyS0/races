/**
 * Supabase Edge Function entry (Deno). Deployed as the function "api", so requests arrive as /api/...,
 * the same paths the Node server serves. Only the Postgres connection comes from Supabase.
 */
import { createApp } from './app';
import { createSql } from './db';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const url = Deno.env.get('DATABASE_URL') ?? Deno.env.get('SUPABASE_DB_URL');
if (!url) throw new Error('SUPABASE_DB_URL is not set');

const sql = createSql(url, 3);
const app = createApp({
  sql,
  defer: (p) => {
    const guarded = p.catch((e) => console.error('background task failed', e));
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(guarded);
  },
});

Deno.serve(app.fetch);
