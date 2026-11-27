/**
 * Maintenance commands:
 *   node dist-server/cli.js migrate
 *   node dist-server/cli.js create-admin <email> [password]   (password from ADMIN_PASSWORD if omitted;
 *                                                             also resets the password of an existing owner)
 *   node dist-server/cli.js hash-password <password>           (prints a hash for manual SQL inserts)
 */
import { createAdmin, hashPassword } from './auth';
import { createSql, migrate } from './db';

const [command, ...args] = process.argv.slice(2);

async function withDb<T>(fn: (sql: ReturnType<typeof createSql>) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const sql = createSql(url, 1);
  try {
    await migrate(sql);
    return await fn(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

try {
  if (command === 'migrate') {
    await withDb(async () => console.log('migrations applied'));
  } else if (command === 'create-admin') {
    const [email, password = process.env.ADMIN_PASSWORD] = args;
    if (!email || !password || password.length < 8) throw new Error('usage: create-admin <email> <password of 8+ characters>');
    await withDb((sql) => createAdmin(sql, email, password));
    console.log(`owner account ready: ${email}`);
  } else if (command === 'hash-password') {
    if (!args[0]) throw new Error('usage: hash-password <password>');
    console.log(await hashPassword(args[0]));
  } else {
    console.log('commands: migrate | create-admin <email> [password] | hash-password <password>');
    process.exitCode = command ? 1 : 0;
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
}
