import type { Sql } from './db';

/**
 * Fixed-window counter shared by every server instance (it lives in Postgres, so it also works on
 * serverless). Returns true while the key is under the limit.
 */
export async function hit(sql: Sql, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const [row] = await sql`
    insert into app.rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when app.rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else app.rate_limits.count + 1 end,
      window_start = case when app.rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else app.rate_limits.window_start end
    returning count`;
  return (row.count as number) <= limit;
}

export function clientIp(header: (name: string) => string | undefined): string {
  return header('x-forwarded-for')?.split(',')[0]?.trim() || header('x-real-ip')?.trim() || 'unknown';
}
